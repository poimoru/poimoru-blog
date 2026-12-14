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

  async function copyInvite(button) {
    var codeElement = document.getElementById('inviteCode');
    if (!codeElement || !button) return;

    var label = button.querySelector('[data-copy-label]') || button;
    var original = label.textContent;
    if (button.dataset.copying) return;
    button.dataset.copying = 'true';
    try {
      await navigator.clipboard.writeText(codeElement.textContent.trim());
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
})();

/* Optional analytics. All public templates already load this deferred script. */
(function () {
  'use strict';
  const footer = document.querySelector('footer.site-footer');
  if (!footer || document.getElementById('analytics-settings')) return;
  const key = 'poimoru.analytics.v1';
  const path = location.pathname.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
  const production = location.origin === 'https://poimoru.com' && window.top === window &&
    document.querySelector('link[rel="canonical"]')?.href === location.origin + path &&
    !/^\/(?:drafts?|previews?)(?:\/|$)/i.test(path) &&
    ![...new URLSearchParams(location.search).keys()].some(k => /^(preview|draft|gtm_preview|gtm_debug|gtm_auth)$/i.test(k));
  const panel = document.createElement('section');
  panel.id = 'analytics-settings';
  panel.setAttribute('aria-label', 'アクセス解析の設定');
  panel.innerHTML = '<strong>アクセス解析の設定</strong> <span role="status"></span>' +
    '<p>記事の読みやすさを改善するため、Google アナリティクスと Microsoft Clarity で閲覧や操作の傾向を調べる予定です。' +
    '許可しなくてもすべての記事を読めます。<a href="/privacy#analytics">詳しく見る</a></p>' +
    '<div><button type="button">許可する</button><button type="button">拒否する</button></div>';
  footer.before(panel);
  const status = panel.querySelector('[role=status]');
  const [allow, deny] = panel.querySelectorAll('button');
  if (!production) {
    status.textContent = 'このページでは計測しません';
    panel.querySelector('div').remove();
    return;
  }

  let started = false;
  let blocked = false;
  function readChoice() {
    if (blocked) return null;
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function clearIdentifiers() {
    try { sessionStorage.removeItem('_cltk'); } catch { /* Storage may be disabled. */ }
    // Only first-party identifiers with the default root path. Never clear unrelated data.
    for (const part of document.cookie.split(';')) {
      const name = part.trim().split('=')[0];
      if (!/^(?:_ga(?:_[a-z0-9]+)?|_gid|_gat(?:_[a-z0-9_]+)?|_clck|_clsk)$/i.test(name)) continue;
      const remove = name + '=; Max-Age=0; Path=/; Secure';
      document.cookie = remove;
      document.cookie = remove + '; Domain=poimoru.com';
    }
  }
  function start() {
    if (started || readChoice() !== 'granted') return;
    started = true;
    const queue = window.dataLayer = window.dataLayer || [];
    function consent() { queue.push(arguments); }
    consent('consent', 'default', {
      analytics_storage: 'denied', ad_storage: 'denied',
      ad_user_data: 'denied', ad_personalization: 'denied'
    });
    consent('consent', 'update', { analytics_storage: 'granted' });
    queue.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-TGBGCGT5';
    document.head.append(script);
  }
  function sync() {
    const choice = readChoice();
    const permitted = choice === 'granted';
    status.textContent = permitted ? '許可済み' : choice === 'denied' ? '拒否済み' : '未選択';
    panel.querySelector('p').hidden = permitted;
    allow.hidden = permitted;
    deny.hidden = choice === 'denied';
    deny.textContent = permitted ? '許可を取り消す' : '拒否する';
    if (permitted) {
      start();
    } else {
      try { clearIdentifiers(); } catch {
        status.textContent += '（Cookie の削除はブラウザの設定をご確認ください）';
      } finally {
        // Removing a script element does not stop code already running.
        if (started) location.reload();
      }
    }
  }
  function save(choice) {
    try {
      if (choice === 'denied') localStorage.removeItem(key);
      localStorage.setItem(key, choice);
    } catch {
      if (choice === 'denied') {
        blocked = true;
        sync();
      }
      status.textContent = '保存できません。ブラウザのサイトデータ設定をご確認ください。';
      return;
    }
    blocked = false;
    sync();
  }
  allow.addEventListener('click', () => save('granted'));
  deny.addEventListener('click', () => save('denied'));
  window.addEventListener('storage', e => { if (e.key === key || e.key === null) sync(); });
  window.addEventListener('pageshow', e => { if (e.persisted) sync(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  sync();
})();
