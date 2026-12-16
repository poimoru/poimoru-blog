const site = 'https://poimoru.com';
const fixedPages = new Set(['/', '/categories/', '/categories/steps', '/categories/travel']);
const articlePath = /^\/articles\/[a-z0-9-]+$/;

function pagePath(request) {
  const reported = request.headers.get('X-Poimoru-Page');
  if (reported !== null) return reported;
  // Compatibility with an already-open page using the previous site.js.
  try {
    const ref = new URL(request.headers.get('Referer'));
    return ref.origin === site && !ref.search ? ref.pathname : '';
  } catch {
    return '';
  }
}

async function isPublished(path, env) {
  if (fixedPages.has(path)) return true;
  if (!articlePath.test(path)) return false;
  try {
    // Use this deployment's static sitemap, not a public URL or a separate list.
    const resp = await env.ASSETS.fetch(new Request(site + '/sitemap.xml'));
    if (!resp.ok) return false;
    const xml = await resp.text();
    for (const [, loc] of xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)) {
      if (loc === site + path) return true;
    }
  } catch {
    // No tracking if publication can't be determined.
  }
  return false;
}

// Only the edge knows the request country. Never use a client-supplied header.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/gtm-eligibility') return env.ASSETS.fetch(request);
    const allowed = env.GTM_JP === 'enabled' &&
      request.method === 'POST' && url.href === site + '/gtm-eligibility' &&
      request.headers.get('Origin') === site && request.cf?.country === 'JP' &&
      await isPublished(pagePath(request), env);
    return new Response(null, {
      status: 204,
      headers: {
        'Cache-Control': 'private, no-store',
        'Cloudflare-CDN-Cache-Control': 'no-store',
        'X-GTM-Allowed': allowed ? '1' : '0'
      }
    });
  }
};
