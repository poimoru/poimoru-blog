const fs = require('node:fs');
const path = require('node:path');
const { categories, available, categoryUrl, stories, articleUrl, escape, thumbnail, time, card } = require('../assets/stories.js');
const root = path.resolve(__dirname, '..');
const origin = 'https://poimoru-blog.satorunaoi0731.workers.dev';
const template = fs.readFileSync(path.join(__dirname, 'catalog-template.html'), 'utf8');
const { header, footer } = require('./sync-site-chrome.cjs');
const check = process.argv.includes('--check');

function output(file, value) {
  const target = path.join(root, file);
  if (!check) fs.writeFileSync(target, value);
  else if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== value) {
    console.error('Generated file out of sync: ' + file);
    process.exitCode = 1;
  }
}

if (!check) fs.mkdirSync(path.join(root, 'categories'), { recursive: true });
for (const [id, name] of categories) {
  const all = id === 'all';
  const title = all ? 'アプリ・サービス一覧' : ['points', 'other'].includes(id) ? name : name + 'で貯める';
  const description = all ? '貯め方から探せる、ポイモルのポイ活アプリ・サービスの実測記事一覧です。'
    : title + 'ポイ活の実測記事をまとめました。';
  const url = origin + categoryUrl(id);
  const indexed = available.some(([key]) => key === id);
  const entries = stories.filter(story => all || story[3].includes(id));
  const html = template.replace('{{metadata}}', [
    `<title>${title} | ポイモル</title>`,
    `<meta name="description" content="${description}">`,
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:title" content="${title} | ポイモル">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${origin}/maldives.jpg">`,
    indexed ? '' : '<meta name="robots" content="noindex,follow">'
  ].filter(Boolean).join('\n  '))
    .replace('{{id}}', id).replace('{{title}}', title)
    .replace('{{breadcrumbs}}', (all ? '' : '<a href="/categories/">アプリ一覧</a><span aria-hidden="true">›</span>') +
      `<span aria-current="page">${all ? 'アプリ一覧' : title}</span>`)
    .replace('{{filters}}', () => available.map(([key, label]) => `<a href="${categoryUrl(key)}"${key === id ? ' aria-current="page"' : ''}>${escape(label)}</a>`).join(''))
    .replace('{{count}}', entries.length + '件')
    .replace('{{results}}', () => entries.length ? entries.slice(0, 10).map(card).join('') :
      '<div class="empty"><p>このカテゴリにはまだ公開記事がありません。</p><a href="/categories/">すべての記事を見る</a></div>')
    .replace('<header class="site-header"></header>', header(false, all))
    .replace('<footer class="site-footer"></footer>', footer);
  output(`categories/${all ? 'index' : id}.html`, html);
}

const sections = available.filter(([id]) => id !== 'all');
const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const arrow = '<svg aria-hidden="true"><use href="#i-arrow"></use></svg>';
function homeSlot(html, name, value) {
  const start = '<!-- generated:' + name + ' -->';
  const end = '<!-- /generated:' + name + ' -->';
  const a = html.indexOf(start);
  const b = html.indexOf(end);
  if (a < 0 || b < a) throw new Error('Missing home slot: ' + name);
  return html.slice(0, a + start.length) + value + html.slice(b);
}
const slots = {
  tabs: sections.map(([id, label]) => `<a href="${categoryUrl(id)}">${escape(label)}</a>`).join(''),
  collections: sections.map(([id, label]) => {
    const title = ['points', 'other'].includes(id) ? label : label + 'で貯める';
    const entries = stories.filter(story => story[3].includes(id)).slice(0, 3);
    return `<section class="collection" id="${id}"><div class="section-head"><h3>${escape(title)}</h3><a class="text-button" href="${categoryUrl(id)}">もっと見る ${arrow}</a></div><div class="story-grid">${entries.map(([key, name]) => `<a class="story" href="${articleUrl(key)}">${thumbnail(key)}<h4>${escape(name)}</h4></a>`).join('')}</div></section>`;
  }).join(''),
  latest: stories.slice(0, 3).map(([id, label, date]) =>
    `<a class="latest-row" href="${articleUrl(id)}">${thumbnail(id)}<div><strong>${escape(label)}</strong>${time(date)}</div></a>`).join('')
};
output('index.html', Object.entries(slots).reduce((html, [name, value]) => homeSlot(html, name, value), home));

// Do not invent lastmod for historical entries whose update date is uncertain.
const historicalLastmod = new Map([['torima-lottery', null], ...['kartie-point', 'linewalk', 'chokkinzu', 'torima', 'odipo'].map(id => [id, '2026-07-25'])]);
const urls = [['/', '2026-07-28'], ...available.map(([id]) => [categoryUrl(id)]),
  ...stories.map(([id, , date]) => [articleUrl(id), historicalLastmod.has(id) ? historicalLastmod.get(id) : date])];
output('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls.map(([url, date]) => `  <url><loc>${escape(origin + url)}</loc>${date ? `<lastmod>${escape(date)}</lastmod>` : ''}</url>\n`).join('') + '</urlset>\n');
