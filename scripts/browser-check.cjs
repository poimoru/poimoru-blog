const assert = require('node:assert/strict');
const { existsSync, readFileSync, readdirSync } = require('node:fs');
const { chromium, webkit, devices } = require('playwright');
const { source: axe } = require('axe-core');
const { serve } = require('./visual-check.cjs');

const headers = Object.fromEntries(readFileSync('_headers', 'utf8').split('\n').filter(line => line.startsWith('  ')).map(line => {
  const colon = line.indexOf(':');
  return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
}));
const articles = readdirSync('articles').filter(name => name.endsWith('.html')).map(name => '/articles/' + name.slice(0, -5));
const pages = ['/', '/categories/', ...articles];

async function checkLayout(browser, origin, options, label) {
  const context = await browser.newContext(options);
  await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
  const page = await context.newPage();
  const blocked = [];
  page.on('console', message => {
    if (/content.security.policy/i.test(message.text())) blocked.push(message.text());
  });
  try {
    for (const url of pages) {
      await page.goto(origin + url);
      const layout = await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        const escaped = [...document.querySelectorAll('main img, main table')].filter(node => {
          if (!node.getClientRects().length || node.closest('.table-wrap')) return false;
          return node.getBoundingClientRect().right > width + 1;
        }).length;
        return { overflow: document.documentElement.scrollWidth > width + 1, escaped };
      });
      assert(!layout.overflow && !layout.escaped, label + ' ' + url + ' has content outside the viewport');
      if (['/articles/kartie-introduction', '/articles/torima-lottery'].includes(url)) {
        const notes = page.locator('.article-content .voice > p');
        assert(await notes.count() > 0, label + ' ' + url + ' is missing article callouts');
        assert(await notes.evaluateAll(nodes => nodes.every(node =>
          getComputedStyle(node).borderTopStyle === 'solid' &&
          getComputedStyle(node, '::before').borderTopStyle === 'solid'
        )), label + ' ' + url + ' has callouts without a bubble');
      }
      const images = await page.locator('main img[src], .article-cover').evaluateAll(async nodes => {
        const local = [...new Set(nodes.map(node => node.src))].filter(src => src.startsWith(location.origin));
        return Promise.all(local.map(async src => {
          const img = new Image(); img.src = src;
          try { await img.decode(); return null; } catch { return src; }
        }));
      });
      assert(!images.some(Boolean), label + ' ' + url + ' missing local images: ' + images.filter(Boolean).join(', '));
    }
    assert.deepEqual(blocked, [], label + ' blocked page resources');
    console.log(label + ': ' + pages.length + ' pages checked');
  } finally { await context.close(); }
}

async function checkOperations(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
  const page = await context.newPage();
  try {
    await page.goto(origin + '/');
    await page.keyboard.press('Tab');
    assert(await page.locator('.skip-link').evaluate(node => document.activeElement === node));
    await page.locator('.hamburger').click();
    assert.equal(await page.locator('.hamburger').getAttribute('aria-expanded'), 'true');
    await page.goto(origin + '/categories/');
    await page.locator('#query').fill('トリマ');
    assert(await page.locator('#results .story').count() > 0);
    assert((await page.locator('#results').innerText()).includes('トリマ'));
    await page.locator('#query').fill('NO_MATCH_8A63');
    assert.equal(await page.locator('#results .story').count(), 0);
    await page.locator('#reset').click();
    assert(await page.locator('#results .story').count() > 0);
    await page.goto(origin + '/articles/kartie-introduction');
    const details = page.locator('.article-rating-details');
    await details.locator('summary').click();
    assert.equal(await details.getAttribute('open'), '');
    const code = (await page.locator('#inviteCode').innerText()).trim();
    await page.locator('.article-quick-invite .copy-btn').click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), code);
    const toc = page.locator('.article-content .toc a[href="#exchange"]').first();
    // The mobile TOC can be collapsed; the target must remain reachable.
    if (await toc.isVisible()) {
      await toc.click();
      assert(new URL(page.url()).hash === '#exchange');
    } else {
      assert.equal(await page.locator('#exchange').count(), 1);
    }
    for (const url of ['/', '/categories/', '/articles/kartie-introduction', '/articles/torima-lottery']) {
      await page.goto(origin + url);
      await page.evaluate(axe);
      const violations = await page.evaluate(async () => (await axe.run()).violations.map(v => ({ id: v.id, impact: v.impact, targets: v.nodes.map(n => n.target) })));
      console.log('Accessibility ' + url + ': ' + JSON.stringify(violations));
      assert(!violations.some(v => v.impact === 'critical' || v.impact === 'serious' ||
        ['landmark-complementary-is-top-level', 'landmark-unique', 'region'].includes(v.id)), url + ' has an accessibility issue');
    }
  } finally { await context.close(); }
}

async function main() {
  const site = await serve('.', headers);
  let chrome, safari;
  try {
    chrome = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
    for (const width of [1280, 820, 375]) {
      await checkLayout(chrome, site.url, { viewport: { width, height: 900 } }, 'Chromium ' + width);
    }
    await checkOperations(chrome, site.url);
    for (const width of [1280, 375]) {
      await require('./check-privacy.cjs')(chrome, site.url, { viewport: { width, height: 844 } });
      await require('./check-gtm.cjs')(chrome, site.url, { viewport: { width, height: 844 } });
    }
    if (process.env.SKIP_WEBKIT !== '1') {
      safari = await webkit.launch();
      await require('./check-privacy.cjs')(safari, site.url, devices['iPhone 13']);
      await require('./check-gtm.cjs')(safari, site.url, devices['iPhone 13']);
      await checkLayout(safari, site.url, devices['iPhone 13'], 'WebKit iPhone emulation');
    } else console.warn('WebKit not run');
    assert(existsSync('assets/progress.json'));
  } finally {
    await safari?.close();
    await chrome?.close();
    site.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
