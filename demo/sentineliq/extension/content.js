/**
 * Page content script: navigation scan request, link hover cache, click intercept.
 * Sends only URL strings to the service worker (V3 URL model). No page HTML / passwords.
 */
(() => {
  const href = location.href;
  if (/^(chrome|chrome-extension|edge|about):/i.test(href)) return;
  if (/sentineliq/i.test(location.hostname)) return;

  const MAIL_HOST =
    /(^|\.)mail\.google\.com$|(^|\.)outlook\.(live|office)\.com$|(^|\.)outlook\.cloud\.microsoft$/i;
  const isMail = MAIL_HOST.test(location.hostname);

  const BLOCK_RISK = 65;
  const HOVER_DEBOUNCE_MS = 250;
  const SPA_DEBOUNCE_MS = 1200;
  const MIN_CONTENT_GROWTH = 80;

  /** @type {Map<string, object>} */
  const linkCache = new Map();
  let lastScannedUrl = '';
  let spaTimer = null;
  let hoverTimer = null;
  let tooltipEl = null;
  let pageScanPending = false;

  function send(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          if (chrome.runtime.lastError) {
            resolve({ result: { verdict: 'ERROR', explanation: chrome.runtime.lastError.message } });
            return;
          }
          resolve(res);
        });
      } catch (e) {
        resolve({ result: { verdict: 'ERROR', explanation: String(e) } });
      }
    });
  }

  function isSkippableHref(raw) {
    if (!raw) return true;
    const s = raw.trim().toLowerCase();
    return (
      s.startsWith('javascript:') ||
      s.startsWith('mailto:') ||
      s.startsWith('tel:') ||
      s.startsWith('#') ||
      s.startsWith('data:')
    );
  }

  function absoluteUrl(anchor) {
    try {
      return new URL(anchor.href, location.href).href;
    } catch {
      return '';
    }
  }

  function shouldBlockLocal(result) {
    return result && result.verdict === 'MALICIOUS' && Number(result.risk_score) >= BLOCK_RISK;
  }

  let tooltipAnchor = null;

  function removeTooltip() {
    if (tooltipEl) {
      tooltipEl.remove();
      tooltipEl = null;
    }
    tooltipAnchor = null;
  }

  function positionTooltip(anchor) {
    if (!tooltipEl || !anchor) return;
    const r = anchor.getBoundingClientRect();
    const w = tooltipEl.offsetWidth || 180;
    const h = tooltipEl.offsetHeight || 36;
    tooltipEl.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - w - 8))}px`;
    tooltipEl.style.top = `${Math.max(8, r.top - h - 6)}px`;
  }

  function borderFor(verdict) {
    if (verdict === 'MALICIOUS') return '#fb7185';
    if (verdict === 'WELL_KNOWN') return '#38bdf8';
    if (verdict === 'ERROR') return '#fbbf24';
    if (verdict === 'BYPASSED') return '#a1a1aa';
    return '#34d399';
  }

  function labelFor(result) {
    if (!result) return 'No result';
    if (result.verdict === 'ERROR') return `SentinelIQ · scan error`;
    if (result.verdict === 'BYPASSED') return `SentinelIQ · not scanned (local/bypass)`;
    const cls = result.v3?.predicted_class || 'unknown';
    if (result.verdict === 'WELL_KNOWN') {
      return `SentinelIQ · well-known · model: ${cls} · risk ${result.risk_score}`;
    }
    return `SentinelIQ · ${cls} · ${result.verdict} · risk ${result.risk_score}`;
  }

  function ensureTooltip() {
    if (tooltipEl) return tooltipEl;
    const tip = document.createElement('div');
    tip.setAttribute('role', 'tooltip');
    tip.dataset.siqTooltip = '1';
    tip.style.cssText =
      'position:fixed;z-index:2147483646;max-width:320px;padding:8px 10px;border-radius:8px;' +
      'font:12px/1.4 system-ui,sans-serif;color:#fafafa;background:#0f172a;border:1px solid #334155;' +
      'box-shadow:0 8px 24px rgba(0,0,0,.35);pointer-events:none;';
    document.documentElement.appendChild(tip);
    tooltipEl = tip;
    return tip;
  }

  function showTooltip(anchor, result, pending = false) {
    if (!anchor) return;
    tooltipAnchor = anchor;
    const tip = ensureTooltip();
    if (pending) {
      tip.style.borderColor = '#818cf8';
      tip.textContent = 'SentinelIQ · scanning link…';
    } else {
      tip.style.borderColor = borderFor(result?.verdict);
      tip.textContent = labelFor(result);
    }
    positionTooltip(anchor);
  }

  async function scanLink(url) {
    if (!url || linkCache.has(url)) return linkCache.get(url);
    const res = await send({ type: 'SCAN_URL', url, explain: false });
    const result = res?.result;
    if (result && result.verdict !== 'ERROR') linkCache.set(url, result);
    return result;
  }

  async function scanPage(reason) {
    if (isMail) return;
    const url = location.href;
    if (pageScanPending && reason !== 'force') return;
    if (url === lastScannedUrl && reason === 'spa') return;
    pageScanPending = true;
    lastScannedUrl = url;
    try {
      await send({ type: 'SCAN_PAGE', url });
    } finally {
      pageScanPending = false;
    }
  }

  function scheduleSpaRescan() {
    if (isMail) return;
    clearTimeout(spaTimer);
    spaTimer = setTimeout(() => {
      if (location.href !== lastScannedUrl) scanPage('spa');
    }, SPA_DEBOUNCE_MS);
  }

  // Initial page scan (URL only)
  if (!isMail) scanPage('load');

  // SPA / dynamic URL changes
  let lastLen = (document.body && document.body.innerText.length) || 0;
  const mo = new MutationObserver(() => {
    const len = (document.body && document.body.innerText.length) || 0;
    if (Math.abs(len - lastLen) >= MIN_CONTENT_GROWTH || location.href !== lastScannedUrl) {
      lastLen = len;
      scheduleSpaRescan();
    }
  });
  if (document.body) {
    mo.observe(document.body, { childList: true, subtree: true, characterData: false });
  }
  window.addEventListener('popstate', () => scheduleSpaRescan());
  const _push = history.pushState;
  const _replace = history.replaceState;
  history.pushState = function (...args) {
    _push.apply(this, args);
    scheduleSpaRescan();
  };
  history.replaceState = function (...args) {
    _replace.apply(this, args);
    scheduleSpaRescan();
  };

  // Hover scan — tooltip always shows (including benign) so the feature is visible
  document.addEventListener(
    'mouseover',
    (e) => {
      const a = e.target?.closest?.('a[href]');
      if (!a) return;
      if (isSkippableHref(a.getAttribute('href') || '')) return;
      const url = absoluteUrl(a);
      if (!url || !/^https?:/i.test(url)) return;

      clearTimeout(hoverTimer);
      const cached = linkCache.get(url);
      if (cached) {
        showTooltip(a, cached);
      } else {
        showTooltip(a, null, true);
      }

      hoverTimer = setTimeout(async () => {
        const result = await scanLink(url);
        // Only update if still hovering the same link
        if (tooltipAnchor === a && result) showTooltip(a, result);
      }, HOVER_DEBOUNCE_MS);
    },
    true,
  );

  document.addEventListener(
    'mouseout',
    (e) => {
      const a = e.target?.closest?.('a[href]');
      if (!a) return;
      const to = e.relatedTarget;
      if (to && (a === to || a.contains(to))) return;
      clearTimeout(hoverTimer);
      if (tooltipAnchor === a) removeTooltip();
    },
    true,
  );

  window.addEventListener('scroll', () => {
    if (tooltipAnchor) positionTooltip(tooltipAnchor);
  }, true);

  // Click intercept — only if already known malicious; never wait for a pending scan
  document.addEventListener(
    'click',
    (e) => {
      const a = e.target?.closest?.('a[href]');
      if (!a || e.defaultPrevented) return;
      if (isSkippableHref(a.getAttribute('href') || '')) return;
      const url = absoluteUrl(a);
      const result = linkCache.get(url);
      if (!shouldBlockLocal(result)) return;
      e.preventDefault();
      e.stopPropagation();
      const q = new URLSearchParams({
        url,
        verdict: result.verdict,
        risk: String(result.risk_score ?? ''),
        class: result.v3?.predicted_class || '',
        explanation: (result.explanation || '').slice(0, 800),
        action: (result.action || '').slice(0, 400),
      });
      location.assign(chrome.runtime.getURL(`blocked.html?${q.toString()}`));
    },
    true,
  );
})();
