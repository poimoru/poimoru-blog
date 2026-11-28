const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const origin = 'https://poimoru-blog.satorunaoi0731.workers.dev';
const standard = ['index.html', 'categories/index.html', 'categories/steps.html', 'categories/travel.html',
  'categories/idle.html', 'sitemap.xml', 'assets/stories.js', 'assets/progress.json'];
const requested = process.argv.slice(2);
const files = [...new Set([...standard, ...(requested.length ? requested : ['articles/kartie-introduction.html', 'articles/torima-lottery.html'])])];
const assets = [];
for (const file of files.filter(name => /^articles\/[a-z0-9-]+\.html$/.test(name))) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  for (const match of html.matchAll(/(?:src|href)="(?:\/articles\/)?(images\/[a-z0-9-]+\.(?:png|svg|jpg|webp))"/g)) {
    assets.push('articles/' + match[1]);
  }
}
function publicUrl(file) {
  assert(/^(?:index\.html|sitemap\.xml|(?:articles|categories|assets)\/[a-z0-9./_-]+)$/.test(file) && !file.includes('..'), 'Not a public file: ' + file);
  return new URL('/' + file.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, ''), origin);
}
async function main() {
  for (const file of new Set([...files, ...assets])) {
    const url = publicUrl(file);
    const response = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error' });
    assert(response.ok, url.pathname + ': ' + response.status);
    assert(Buffer.from(await response.arrayBuffer()).equals(fs.readFileSync(path.join(root, file))), 'Published content differs: ' + url.pathname);
    if (file === 'index.html') assert(response.headers.has('content-security-policy'), 'Missing browser policy');
    console.log('Verified ' + url.pathname);
  }
  for (const file of ['/content/articles/pages.json', '/previews/kartie-introduction.html', '/scripts/build-articles.rb']) {
    const response = await fetch(origin + file, { signal: AbortSignal.timeout(15000) });
    assert.equal(response.status, 404, 'Internal file must not be served: ' + file);
    await response.body?.cancel();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
