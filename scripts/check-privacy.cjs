const assert = require('node:assert/strict');

// Serve the candidate at the production origin in an isolated browser context.
// No live requests, including third-party resources, may leave this fixture.
module.exports = async function checkPrivacy(browser, origin, options) {
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  const site = 'https://poimoru.com';
  const context = await browser.newContext({ ...options, serviceWorkers: 'block' });
  const unexpected = [];
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== site) {
      const font = url.origin === 'https://fonts.googleapis.com' && request.resourceType() === 'stylesheet';
      const icon = url.origin === 'https://is1-ssl.mzstatic.com' && request.resourceType() === 'image';
      if (!font && !icon) unexpected.push(url.origin);
      return route.abort();
    }
    if (url.pathname === '/gtm-eligibility' && request.method() === 'POST') {
      const { default: worker } = await import('../worker.mjs');
      const req = new Request(url, { method: 'POST', headers: request.headers() });
      const res = await worker.fetch(req, JSON.parse(require('node:fs').readFileSync('wrangler.jsonc')).vars);
      return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers) });
    }
    if (request.method() !== 'GET' || /^(?:ping|eventsource)$/.test(request.resourceType())) {
      unexpected.push(url.pathname);
      return route.abort();
    }
    const response = await context.request.get(origin + url.pathname, { maxRedirects: 0 });
    return route.fulfill({ response });
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('poimoru.analytics.v1', 'granted');
    window.policyBlocks = [];
    document.addEventListener('securitypolicyviolation', e => window.policyBlocks.push(e.blockedURI));
  });

  async function verifyPage() {
    await page.waitForLoadState('networkidle');
    assert.equal(await page.locator('#analytics-settings, iframe, script[src*="googletagmanager"], script[src*="clarity.ms"]').count(), 0);
    assert.equal(await page.getByRole('button', { name: /許可する|拒否する|許可を取り消す/ }).count(), 0);
    assert.deepEqual(await page.evaluate(() => window.policyBlocks), []);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert.deepEqual((await context.cookies()).filter(c => /^(_ga|_gid|_clck|_clsk)/.test(c.name)), []);
    assert.deepEqual(unexpected, []);
  }

  try {
    for (const path of ['/', '/articles/torima-introduction', '/articles/torima-lottery']) {
      await page.goto(site + path);
      await verifyPage();
      await page.locator('footer').getByRole('link', { name: 'プライバシーポリシー' }).click();
      await page.waitForURL(/\/privacy(?:\.html)?$/);
      await verifyPage();
      assert.equal(await page.locator('#analytics').innerText(), '2. アクセス解析・外部送信');
      const policy = await page.locator('main').innerText();
      assert.doesNotMatch(policy, /導入予定|準備中|GTM|タグ マネージャー/);
      assert.match(policy, /日本国内/);
      assert.match(policy, /録画.*マスキング/);
      for (const id of ['cloudflare', 'ga4', 'clarity']) {
        await page.locator('main a[href="#' + id + '"]').click();
        await page.waitForURL('**#' + id);
        const list = page.locator('#' + id + ' + ul, #' + id + ' + p + ul');
        assert.equal(await list.locator('li').count(), id === 'cloudflare' ? 4 : 3);
        if (id !== 'cloudflare') {
          const purpose = await page.locator('#' + id + ' + p').innerText();
          assert.match(purpose, id === 'ga4' ? /流入元.*Googleに送信.*集計/ : /スクロール.*Microsoftに送信.*改善/);
        }
        assert.match(await list.innerText(), /送信先.*(Google LLC|Microsoft Corporation|Cloudflare, Inc\.)/);
        assert.match(await list.innerText(), /無効化方法/);
        assert(await list.locator('a[href^="https://"]').count() >= 2);
      }
    }
    await verifyPage();
    console.log(browser.browserType().name(), options.viewport.width, 'footer links OK, no consent UI or new analytics');
  } finally {
    await context.unrouteAll({ behavior: 'wait' });
    await context.close();
  }
};
