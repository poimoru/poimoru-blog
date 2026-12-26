const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');

module.exports = async function checkGtm(browser, origin, options, payload = 'window.gtmLoaded = true;') {
  const { default: worker } = await import('../worker.mjs');
  const config = JSON.parse(readFileSync('wrangler.jsonc'));
  assert.equal(config.main, 'worker.mjs');
  assert.deepEqual(config.assets.run_worker_first, ['/gtm-eligibility']);
  const site = 'https://poimoru.com';
  assert.equal(config.vars.GTM_JP, 'enabled');
  const sitemap = readFileSync('sitemap.xml', 'utf8');
  const newPath = '/articles/sample-future-article';
  const absentPath = '/articles/gtm-test-unpublished';
  const mockSitemap = sitemap.replace('</urlset>', '<url><loc>' + site + newPath + '</loc></url></urlset>');
  const publishedAssets = {
    fetch(request) {
      assert.equal(request.url, site + '/sitemap.xml');
      return new Response(mockSitemap, { headers: { 'Content-Type': 'application/xml' } });
    }
  };
  const requestFrom = (path, country = 'JP', header = 'X-Poimoru-Page') => {
    const request = new Request(site + '/gtm-eligibility', { method: 'POST',
      headers: { Origin: site, [header]: header === 'Referer' ? site + path : path } });
    request.cf = { country };
    return request;
  };
  const jp = requestFrom('/');
  jp.cf = { country: 'JP' };
  assert.equal((await worker.fetch(jp, config.vars)).headers.get('X-GTM-Allowed'), '1');
  for (const [path, want] of [[newPath, '1'], [absentPath, '0'], [newPath + '-prefix', '0'],
    ['/privacy', '0'], ['/previews/gtm-test-future-article', '0'], [newPath + '?gtm_debug=1', '0']]) {
    const res = await worker.fetch(requestFrom(path), { ...config.vars, ASSETS: publishedAssets });
    assert.equal(res.headers.get('X-GTM-Allowed'), want, path);
  }
  const legacy = await worker.fetch(requestFrom('/articles/torima-introduction', 'JP', 'Referer'),
    { ...config.vars, ASSETS: publishedAssets });
  assert.equal(legacy.headers.get('X-GTM-Allowed'), '1');
  const assetFailure = await worker.fetch(requestFrom(newPath),
    { ...config.vars, ASSETS: { fetch: async () => new Response(null, { status: 503 }) } });
  assert.equal(assetFailure.headers.get('X-GTM-Allowed'), '0');
  for (const host of ['https://preview.example.workers.dev', site]) {
    const req = new Request(host + '/gtm-eligibility', { method: 'POST', headers: { Origin: host } });
    req.cf = { country: 'JP' };
    const res = await worker.fetch(req, { GTM_JP: host === site ? 'disabled' : 'enabled', ASSETS: publishedAssets });
    assert.equal(res.headers.get('X-GTM-Allowed'), '0');
  }
  const src = 'https://www.googletagmanager.com/gtm.js?id=GTM-TGBGCGT5';
  const context = await browser.newContext({ ...options, serviceWorkers: 'block' });
  const page = await context.newPage();
  // Observe fetch settlement in the page, including a blocked or failed POST.
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (...args) => {
      const result = original(...args);
      if (args[0] !== '/gtm-eligibility') return result;
      return result.finally(() => { window.gateSettled = true; });
    };
  });
  await page.addInitScript(() => {
    window.copyAttempts = 0;
    Object.defineProperty(navigator, 'clipboard', { value: {
      async writeText() {
        window.copyAttempts++;
        if (window.denyCopy) throw new Error('denied');
      }
    } });
  });
  const unexpected = [];
  let country, gate, loads, enabled;
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.href === src) {
      loads++;
      return route.fulfill({ contentType: 'application/javascript', body: payload });
    }
    if (![site, 'https://preview.example.workers.dev'].includes(url.origin)) {
      if (!['fonts.googleapis.com', 'fonts.gstatic.com', 'is1-ssl.mzstatic.com'].includes(url.hostname))
        unexpected.push(url.origin);
      return route.abort();
    }
    if (url.pathname === '/gtm-eligibility') {
      gate++;
      if (country === 'error') return route.abort();
      const request = new Request(url, { method: req.method(), headers: req.headers() });
      if (country) request.cf = { country };
      request.headers.set('CF-IPCountry', 'JP'); // Must not override edge metadata.
      const res = await worker.fetch(request, { GTM_JP: enabled, ASSETS: publishedAssets });
      assert.equal(res.headers.get('Cache-Control'), 'private, no-store');
      assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store');
      return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers) });
    }
    if (req.method() !== 'GET') unexpected.push(url.pathname);
    // Serve a copy of a public article at synthetic URLs without publishing any fixture.
    const pathname = [newPath, absentPath].includes(url.pathname) ? '/articles/torima-lottery' : url.pathname;
    const response = await context.request.get(origin + pathname, { maxRedirects: 0 });
    return route.fulfill({ response });
  });
  try {
    for (const [region, path, expected, calls = 1, flag = 'enabled'] of [
      ['JP', '/', 0, 1, 'disabled'], ['JP', '/', 1], ['DE', '/', 0],
      ['JP', '/articles/torima-introduction', 1], ['GB', '/', 0],
      ['JP', '/articles/torima-lottery', 1], ['CH', '/', 0],
      ['JP', newPath, 0, 1, 'disabled'], [undefined, newPath, 0],
      ['JP', newPath, 1], ['JP', absentPath, 0], ['US', newPath, 0],
      [undefined, '/', 0], ['XX', '/', 0], ['US', '/', 0], ['error', '/', 0],
      ['JP', '/?utm_source=x&utm_medium=social&utm_campaign=launch-2027', 1],
      ['JP', '/articles/torima-introduction?utm_source=x&utm_medium=social#exchange', 1],
      ['JP', '/articles/torima-lottery?utm_source=newsletter&utm_content=link_1', 1],
      ['JP', newPath + '?utm_source=x', 1], ['JP', absentPath + '?utm_source=x', 0],
      ['US', '/?utm_source=x', 0], [undefined, '/?utm_source=x', 0],
      ['JP', '/?utm_source=x', 0, 1, 'disabled'],
      ['JP', '/?gtm_debug=1', 0, 0],
      ['JP', '/?utm_source=x&gtm_preview=env-1', 0, 0],
      ['JP', '/?utm_source=x&preview=true', 0, 0],
      ['JP', '/?utm_source=x&utm_source=y', 0, 0],
      ['JP', '/?utm_source=person%40example.com', 0, 0],
      ['JP', '/?utm_source=https%3A%2F%2Fexample.com', 0, 0],
      ['JP', '/?utm_source=', 0, 0], ['JP', '/?page=2', 0, 0],
      ['JP', '/?utm_source=x#tagassistant', 0, 0], ['JP', '/#preview', 0, 0],
      ['JP', 'https://preview.example.workers.dev/', 0, 0]
    ]) {
      country = region;
      enabled = flag;
      loads = gate = 0;
      // Network idle alone can precede execution of deferred scripts on a busy runner.
      await page.goto(new URL(path, site).href, { waitUntil: 'load' });
      if (calls) await page.waitForFunction(() => window.gateSettled === true);
      if (expected) await page.waitForFunction(() => window.gtmLoaded === true);
      await page.waitForLoadState('networkidle');
      assert.deepEqual([gate, loads], [calls, expected], String(region) + path);
      assert.equal(await page.locator('iframe').count(), 0);
      assert.doesNotMatch((await page.locator('noscript').allTextContents()).join(''), /iframe|googletagmanager/i);
      assert.equal(await page.locator('script[src="' + src + '"]').count(), expected);
      assert.equal(await page.evaluate(() => Boolean(window.gtmLoaded)), Boolean(expected));
      assert.equal(await page.evaluate(() => (window.dataLayer || []).filter(x => x?.event === 'poimoru_analytics_eligible').length), expected);
      const pathname = new URL(path, site).pathname;
      if (pathname.startsWith('/articles/')) {
        const button = page.locator('main .copy-btn').first();
        const copies = () => page.evaluate(() => (window.dataLayer || []).filter(x => x?.event === 'code_copy'));
        await page.evaluate(() => { window.denyCopy = true; });
        await button.click();
        await page.waitForFunction(() => document.querySelector('#copy-status')?.textContent.includes('できません'));
        assert.deepEqual(await copies(), []);
        await page.evaluate(() => { window.denyCopy = false; });
        // Use the dynamically rendered button, including its nested label.
        await page.evaluate(() => {
          const label = document.querySelector('.article-floating [data-copy-label]');
          label.click();
          label.click();
        });
        const slug = pathname.split('/').pop();
        assert.equal(await page.evaluate(() => window.copyAttempts), 2);
        assert.deepEqual(await copies(), expected ? [
          { event: 'code_copy', app_slug: pathname === newPath ? 'sample' : 'torima', article_slug: slug }
        ] : []);
      }
      assert.deepEqual(unexpected, []);
      assert.deepEqual(await context.cookies(), []);
    }
    console.log(browser.browserType().name(), options.viewport.width, 'GTM regional checks passed');
  } finally {
    await context.unrouteAll({ behavior: 'wait' });
    await context.close();
  }
};
