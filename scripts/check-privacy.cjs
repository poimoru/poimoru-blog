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
      assert.equal(await page.locator('#analytics').innerText(), 'アクセス解析・外部送信');
      const policy = await page.locator('main').innerText();
      assert.doesNotMatch(policy, /導入予定|準備中|GTM|タグ マネージャー|日本国内からのアクセスと判定/);
      assert.match(policy, /Google Analytics 4.*流入元.*Cookie.*Googleに送信/);
      assert.match(policy, /Microsoft Clarity.*閲覧ページ.*クリック.*スクロール.*Cookie.*Microsoftに送信.*操作を録画のように確認して使いやすさを改善します/);
      assert.match(policy, /Cloudflare Web Analytics.*Cookieを使わず/);
      assert.match(policy, /オプトアウト/);
      assert.equal(await page.locator('main a, main strong, main b, main ul, main ol, main img').count(), 0);
    }
    await verifyPage();
    // Legal pages use the same typography and spacing on each viewport.
    async function legalStyle() {
      return page.locator('main > .article-content').evaluate(body => {
        const keys = ['fontSize', 'fontWeight', 'lineHeight', 'color', 'backgroundColor',
          'paddingTop', 'paddingLeft', 'marginTop', 'marginBottom', 'borderLeftWidth'];
        return ['h1', 'p.updated', 'h2', 'h2 + p'].map(selector => {
          const element = body.querySelector(selector);
          const styles = getComputedStyle(element);
          return keys.map(key => styles[key]);
        });
      });
    }
    const privacyStyle = await legalStyle();
    await page.goto(site + '/disclaimer');
    await verifyPage();
    assert.deepEqual(await legalStyle(), privacyStyle);
    console.log(browser.browserType().name(), options.viewport.width, 'legal pages share a layout; tags absent');
  } finally {
    await context.unrouteAll({ behavior: 'wait' });
    await context.close();
  }
};
