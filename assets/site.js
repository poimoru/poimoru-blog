/* ポイモルブログ 共通スクリプト v3 */
(function () {
  'use strict';

  function setNav(open) {
    var nav = document.getElementById('navMenu');
    var button = document.querySelector('.hamburger');
    if (!nav || !button) return;

    nav.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'メニューを閉じる' : 'メニューを開く');
  }

  function setupNavigation() {
    var button = document.querySelector('.hamburger');
    var nav = document.getElementById('navMenu');
    if (!button || !nav) return;

    button.addEventListener('click', function () {
      setNav(button.getAttribute('aria-expanded') !== 'true');
    });
    nav.addEventListener('click', function (event) {
      if (event.target.closest('a')) setNav(false);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') setNav(false);
    });
    document.addEventListener('click', function (event) {
      if (!nav.classList.contains('open')) return;
      if (!nav.contains(event.target) && !button.contains(event.target)) setNav(false);
    });

    var header = nav.closest('.site-header');
    if (!header) return;
    var lastY = Math.max(0, window.scrollY);
    window.addEventListener('scroll', function () {
      var y = Math.max(0, window.scrollY);
      var delta = y - lastY;
      if (y <= 64 || delta < -5 || nav.classList.contains('open')) {
        header.classList.remove('is-hidden');
      } else if (y > 128 && delta > 5) {
        header.classList.add('is-hidden');
      }
      if (Math.abs(delta) > 5 || y <= 64) lastY = y;
    }, { passive: true });
  }

  function setCopyStatus(message) {
    var status = document.getElementById('copy-status');
    if (!status) {
      status = document.createElement('span');
      status.id = 'copy-status';
      status.className = 'visually-hidden';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      document.body.appendChild(status);
    }
    status.textContent = message;
  }

  // Never read the clipboard, button text or code for analytics.
  async function reportCodeCopy() {
    const article = location.pathname.match(/^\/articles\/([a-z0-9-]+)$/);
    if (!article || !(await analyticsReady)) return;
    const slug = article[1];
    const app = document.body.dataset.appSlug || slug.split('-')[0];
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(app)) return;
    window.dataLayer.push({ event: 'code_copy', app_slug: app, article_slug: slug });
  }

  async function copyInvite(button) {
    var codeElement = document.getElementById('inviteCode');
    if (!codeElement || !button || !codeElement.textContent.trim()) return;

    var label = button.querySelector('[data-copy-label]') || button;
    var original = label.textContent;
    if (button.dataset.copying) return;
    button.dataset.copying = 'true';
    try {
      await navigator.clipboard.writeText(codeElement.textContent.trim());
      // Tracking must not delay or change clipboard feedback.
      reportCodeCopy().catch(function () {});
      label.textContent = 'コピーしました';
      setCopyStatus('招待コードをコピーしました');
    } catch (error) {
      label.textContent = 'コピーできませんでした';
      setCopyStatus('招待コードをコピーできませんでした');
    }
    window.setTimeout(function () {
      label.textContent = original;
      delete button.dataset.copying;
    }, 1600);
  }

  function setupCopyButtons() {
    document.querySelectorAll('.copy-btn[onclick]').forEach(button => button.removeAttribute('onclick'));
    document.addEventListener('click', function (event) {
      var button = event.target.closest('.copy-btn');
      if (button) copyInvite(button);
    });
  }

  async function updateMaldivesMeter() {
    var fill = document.getElementById('meter-fill') || document.querySelector('.meter-fill');
    var progress = document.getElementById('catalog-meter');
    if (!fill && !progress) return;

    var controller = new AbortController();
    var timeout = window.setTimeout(function () { controller.abort(); }, 4000);

    try {
      var response = await fetch('/assets/progress.json', { signal: controller.signal });
      if (!response.ok) throw new Error('meter request failed');
      var json = await response.json();
      var current = json.currentYen;
      if (!Number.isSafeInteger(current) || current < 0) throw new Error('meter value invalid');

      var target = 1000000;
      var pct = Math.min(100, Math.max(0, current / target * 100)).toFixed(1);
      if (progress) progress.value = pct;
      if (fill) {
        fill.style.width = pct + '%';
        fill.parentElement.setAttribute('aria-valuenow', pct);
      }

      var pctElement = document.getElementById('meter-pct') ||
        document.querySelector('.meter-label span:last-child');
      if (pctElement) pctElement.textContent = pct + '%';

      var note = document.getElementById('meter-note') || document.querySelector('.meter-note');
      if (note) {
        note.textContent = '累計 ' + current.toLocaleString() +
          '円 ／ 目標 ' + target.toLocaleString() + '円' +
          (/^\d{4}-\d{2}-\d{2}$/.test(json.asOf) ? '（' + json.asOf.replaceAll('-', '/') + '時点）' : '');
      }
    } catch (error) {
      var noteElement = document.getElementById('meter-note') || document.querySelector('.meter-note');
      if (noteElement && noteElement.textContent.indexOf('読み込み中') !== -1) {
        noteElement.textContent = '進捗は次回読み込み時に更新されます';
      }
    } finally {
      window.clearTimeout(timeout);
    }
  }

  function wrapTables() {
    document.querySelectorAll('.article-content table').forEach(function (table, index) {
      if (table.parentElement.classList.contains('table-wrap')) return;
      var wrapper = document.createElement('div');
      wrapper.className = 'table-wrap';
      wrapper.tabIndex = 0;
      wrapper.setAttribute('role', 'region');
      wrapper.setAttribute('aria-label', 'データ表 ' + (index + 1) + '。横にスクロールできます');
      table.parentNode.insertBefore(wrapper, table);
      wrapper.appendChild(table);
    });
  }

  function buildBackToTop() {
    var button = document.createElement('button');
    button.className = 'back-to-top';
    button.type = 'button';
    button.textContent = '↑';
    button.hidden = true;
    button.setAttribute('aria-label', 'ページの先頭へ戻る');
    button.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'instant' });
    });

    function updateVisibility() {
      button.hidden = window.scrollY <= 600;
    }
    window.addEventListener('scroll', updateVisibility, { passive: true });
    updateVisibility();
    document.body.appendChild(button);
  }

  function improveExternalLinks() {
    document.querySelectorAll('a[target="_blank"]').forEach(function (link) {
      if (!link.getAttribute('aria-label')) {
        link.setAttribute('aria-label', link.textContent.trim() + '（新しいタブで開きます）');
      }
    });
  }

  function initialize() {
    wrapTables();
    setupNavigation();
    setupCopyButtons();
    buildBackToTop();
    improveExternalLinks();
    updateMaldivesMeter();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, { once: true });
  } else {
    initialize();
  }

  // Only explicitly supported, non-personal campaign labels may enable analytics.
  // Fail closed on preview/debug flags, duplicate keys or any other query parameter.
  function hasSafeAnalyticsQuery(search) {
    const allowed = new Set(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content',
      'utm_term', 'utm_id', 'utm_source_platform', 'utm_creative_format', 'utm_marketing_tactic']);
    const seen = new Set();
    for (const [name, value] of new URLSearchParams(search)) {
      if (!allowed.has(name) || seen.has(name) || !/^[a-zA-Z0-9._~-]{1,100}$/.test(value)) return false;
      seen.add(name);
    }
    return true;
  }

  // A static page may be shared across regions. Check each navigation separately.
  const analyticsReady = (async function () {
    const fixedPages = ['/', '/categories/', '/categories/steps', '/categories/travel'];
    const articlePath = /^\/articles\/[a-z0-9-]+$/;
    if (location.origin !== 'https://poimoru.com' || window.top !== window ||
        !hasSafeAnalyticsQuery(location.search) || /gtm_|preview|tagassistant/i.test(location.hash) ||
        (!fixedPages.includes(location.pathname) && !articlePath.test(location.pathname))) return;
    try {
      const response = await fetch('/gtm-eligibility', {
        headers: { 'X-Poimoru-Page': location.pathname },
        method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', mode: 'same-origin'
      });
      if (response.status !== 204 || response.headers.get('X-GTM-Allowed') !== '1' ||
          document.querySelector('script[src^="https://www.googletagmanager.com/"]')) return;
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      window.dataLayer.push({ event: 'poimoru_analytics_eligible' });
      const script = document.createElement('script');
      script.async = true;
      script.referrerPolicy = 'no-referrer';
      script.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-TGBGCGT5';
      document.head.appendChild(script);
      return true;
    } catch {
      // No delivery on network errors.
    }
  })();
})();
