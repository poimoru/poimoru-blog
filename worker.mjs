// Only the edge knows the request country. Never use a client-supplied header.
export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/gtm-eligibility') return env.ASSETS.fetch(request);
    const allowed = env.GTM_JP === 'enabled' &&
      request.method === 'POST' && url.href === 'https://poimoru.com/gtm-eligibility' &&
      request.headers.get('Origin') === url.origin && request.cf?.country === 'JP';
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
