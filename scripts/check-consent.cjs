const assert = require('node:assert/strict');

// Render the actual templates, scripts and CSP. Only the loopback fixture server
// is contacted. A permitted container request receives inert test code.
module.exports = async function checkConsent(browser, origin) {
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  const production = 'https://poimoru.com';
  const container = 'https://www.googletagmanager.com/gtm.js?id=GTM-TGBGCGT5';
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, serviceWorkers: 'block'
  });
  const requests = [];
  const key = 'poimoru.analytics.v1';
  const hosts = [production, 'https://example.workers.dev', 'https://www.poimoru.com',
    'https://test.poimoru.com', 'https://branch-example.workers.dev', origin];
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (hosts.includes(url.origin)) {
      const path = url.pathname === '/previews/sample' ? '/' : url.pathname;
      const response = await context.request.get(origin + path, { maxRedirects: 0 });
      return route.fulfill({ response });
    }
    if (['https://fonts.googleapis.com', 'https://is1-ssl.mzstatic.com'].includes(url.origin)) {
      return route.abort();
    }
    requests.push(url.href);
    if (url.href === container) {
      return route.fulfill({ contentType: 'application/javascript', body: `
        window.testLoaded = true;
        sessionStorage.setItem('_cltk', 'fixture');
        for (const id of ['_ga', '_ga_TEST', '_clck', '_clsk']) {
          document.cookie = id + '=fixture; Path=/; Secure';
        }
      ` });
    }
    return route.abort();
  });

  const page = await context.newPage();
  const panel = page.locator('#analytics-settings');
  const click = name => panel.getByRole('button', { name, exact: true }).click();
  const cookies = async () => (await context.cookies(production)).map(c => c.name).sort();
  const ready = p => p.waitForFunction(() => window.testLoaded === true);
  try {
    await page.goto(production + '/');
    assert.match(await panel.innerText(), /未選択/);
    assert.equal(await page.locator('iframe, script[src*="googletagmanager"]').count(), 0);
    assert.deepEqual(await cookies(), []);
    assert.deepEqual(requests, []);
    await click('拒否する');
    await page.reload();
    assert.match(await panel.innerText(), /拒否済み/);
    assert.deepEqual(requests, []);
    assert.deepEqual(await cookies(), []);

    await click('許可する');
    await ready(page);
    assert.deepEqual(requests, [container]);
    const queue = await page.evaluate(() => dataLayer.map(item => item.event || Array.from(item)));
    assert.deepEqual(queue, [
      ['consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied',
        ad_user_data: 'denied', ad_personalization: 'denied' }],
      ['consent', 'update', { analytics_storage: 'granted' }], 'gtm.js'
    ]);
    await page.reload();
    await ready(page);
    assert.deepEqual(requests, [container, container]);
    const second = await context.newPage();
    await second.goto(production + '/privacy');
    await ready(second);
    assert.deepEqual(requests, [container, container, container]);
    requests.length = 0;
    await page.evaluate(() => { document.cookie = 'unrelated=keep; Path=/; Secure'; });
    assert.deepEqual(await cookies(), ['_clck', '_clsk', '_ga', '_ga_TEST', 'unrelated']);
    await Promise.all([page.waitForEvent('load'), second.waitForEvent('load'), click('許可を取り消す')]);
    for (const tab of [page, second]) {
      assert.equal(await tab.evaluate(() => typeof window.testLoaded), 'undefined');
      assert.equal(await tab.evaluate(() => sessionStorage.getItem('_cltk')), null);
      assert.match(await tab.locator('#analytics-settings').innerText(), /拒否済み/);
    }
    await second.close();
    await page.goto(production + '/articles/torima-lottery');
    assert.match(await panel.innerText(), /拒否済み/);
    assert.deepEqual(await cookies(), ['unrelated']);
    assert.deepEqual(requests, []);

    const restricted = await context.newPage();
    await restricted.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new Error('Unavailable'); } });
    });
    await restricted.goto(production + '/');
    await restricted.getByRole('button', { name: '許可する', exact: true }).click();
    assert.match(await restricted.locator('#analytics-settings').innerText(), /保存できません/);
    assert.deepEqual(requests, []);
    await restricted.close();

    // Pre-seed permission so a missing origin guard cannot pass by default.
    requests.length = 0;
    await page.addInitScript(k => localStorage.setItem(k, 'granted'), key);
    for (const url of [...hosts.slice(1), production + '/previews/sample', production + '/?preview=1']) {
      await page.goto(url);
      assert.match(await panel.innerText(), /計測しません/, url + " => " + page.url());
      assert.equal(await page.locator('script[src*="googletagmanager"]').count(), 0);
    }
    assert.deepEqual(requests, []);
    console.log(browser.browserType().name() + ': consent, revocation, tabs and preview isolation OK');
  } finally { await context.close(); }
};
