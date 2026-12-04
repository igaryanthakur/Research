/**
 * Gmail / Outlook: extract links from the open message and score them with V3 (URL text only).
 * Does not send email body text, sender, or attachments to the backend.
 */
(() => {
  const MAX_LINKS = 8;
  const DEBOUNCE_MS = 400;
  const SCAN_CONCURRENCY = 3;

  /** @type {Set<string>} */
  const seen = new Set();
  let timer = null;
  let bannerEl = null;

  const TRUSTED =
    /(^|\.)(google|gmail|googleapis|gstatic|microsoft|office|outlook|live|aka\.ms)\./i;

  function send(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          if (chrome.runtime.lastError) resolve(null);
          else resolve(res);
        });
      } catch {
        resolve(null);
      }
    });
  }

  function messageRoot() {
    return (
      document.querySelector('.a3s.aiL') ||
      document.querySelector('[data-message-id] .a3s') ||
      document.querySelector('[role="listitem"] [aria-label*="Message body"]') ||
      document.querySelector('[role="main"] .allowTextSelection') ||
      document.querySelector('[role="main"]')
    );
  }

  function identityKey(root) {
    const text = (root?.innerText || '').slice(0, 120);
    const subj =
      document.querySelector('h2.hP')?.textContent ||
      document.querySelector('[role="heading"]')?.textContent ||
      location.href;
    return `${subj}|${text}`.slice(0, 200);
  }

  function collectLinks(root) {
    const out = [];
    const set = new Set();
    if (!root) return out;
    root.querySelectorAll('a[href]').forEach((a) => {
      let href = a.href || '';
      if (!/^https?:/i.test(href)) return;
      try {
        const u = new URL(href);
        if (TRUSTED.test(u.hostname)) return;
        // Unwrap common redirect query params when present
        for (const key of ['url', 'redirect', 'u', 'q', 'next', 'dest', 'target', 'link']) {
          const v = u.searchParams.get(key);
          if (v && /^https?:/i.test(v)) {
            href = v;
            break;
          }
        }
      } catch {
        return;
      }
      const norm = href.split('#')[0];
      if (set.has(norm)) return;
      set.add(norm);
      out.push(norm);
      if (out.length >= MAX_LINKS) return;
    });
    return out.slice(0, MAX_LINKS);
  }

  function ensureBanner() {
    if (bannerEl && document.contains(bannerEl)) return bannerEl;
    const el = document.createElement('div');
    el.id = 'siq-mail-banner';
    el.setAttribute('role', 'status');
    el.style.cssText =
      'position:sticky;top:0;z-index:2147483645;padding:10px 14px;font:13px/1.4 system-ui,sans-serif;' +
      'display:flex;gap:12px;align-items:center;justify-content:space-between;' +
      'border-bottom:1px solid rgba(255,255,255,.12);';
    bannerEl = el;
    return el;
  }

  function paintBanner(summary) {
    const root = messageRoot();
    if (!root || !root.parentElement) return;
    const el = ensureBanner();
    const worst = summary.worst;
    const bg =
      worst === 'MALICIOUS'
        ? '#4c0519'
        : worst === 'ERROR'
          ? '#451a03'
          : worst === 'WELL_KNOWN'
            ? '#0c4a6e'
            : '#052e16';
    el.style.background = bg;
    el.style.color = '#f8fafc';
    el.replaceChildren();
    const left = document.createElement('div');
    left.textContent = summary.text;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Dismiss';
    btn.style.cssText =
      'cursor:pointer;border:1px solid rgba(255,255,255,.3);background:transparent;color:inherit;border-radius:6px;padding:4px 10px;';
    btn.addEventListener('click', () => el.remove());
    el.append(left, btn);
    if (!el.parentElement) root.parentElement.insertBefore(el, root);
  }

  function highlightLink(href, result) {
    if (!result || (result.verdict !== 'MALICIOUS' && result.verdict !== 'WELL_KNOWN')) return;
    document.querySelectorAll(`a[href]`).forEach((a) => {
      if (a.href !== href && !href.startsWith(a.href) && a.href.indexOf(href) === -1) {
        try {
          if (new URL(a.href).href.split('#')[0] !== href.split('#')[0]) return;
        } catch {
          return;
        }
      }
      a.style.outline = result.verdict === 'MALICIOUS' ? '2px solid #fb7185' : '2px solid #38bdf8';
      a.title = `SentinelIQ: ${result.verdict} · ${result.v3?.predicted_class || ''} · risk ${result.risk_score}`;
    });
  }

  async function mapPool(items, limit, fn) {
    const results = new Array(items.length);
    let i = 0;
    async function worker() {
      while (i < items.length) {
        const idx = i++;
        results[idx] = await fn(items[idx], idx);
      }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
    return results;
  }

  async function scanOpenMessage() {
    const root = messageRoot();
    if (!root) {
      console.info('[SentinelIQ] email: no message root yet');
      return;
    }
    const id = identityKey(root);
    if (seen.has(id)) return;
    const links = collectLinks(root);
    if (!links.length) {
      seen.add(id);
      paintBanner({
        worst: 'BENIGN',
        text: 'SentinelIQ: no external links to score with V3 in this message.',
      });
      return;
    }

    seen.add(id);
    paintBanner({ worst: 'PENDING', text: `SentinelIQ: scoring ${links.length} link(s) with V3…` });

    const results = await mapPool(links, SCAN_CONCURRENCY, async (url) => {
      const res = await send({ type: 'SCAN_URL', url, explain: false });
      return { url, result: res?.result };
    });

    let worst = 'BENIGN';
    let malicious = 0;
    for (const { url, result } of results) {
      if (!result) {
        worst = 'ERROR';
        continue;
      }
      if (result.verdict === 'MALICIOUS') {
        malicious += 1;
        worst = 'MALICIOUS';
      } else if (result.verdict === 'ERROR' && worst !== 'MALICIOUS') {
        worst = 'ERROR';
      } else if (result.verdict === 'WELL_KNOWN' && worst === 'BENIGN') {
        worst = 'WELL_KNOWN';
      }
      highlightLink(url, result);
    }

    const text =
      worst === 'MALICIOUS'
        ? `SentinelIQ: ${malicious} link(s) look malicious to V3. Hover highlighted links for details.`
        : worst === 'ERROR'
          ? 'SentinelIQ: some link scans failed (is the V3 backend running?).'
          : worst === 'WELL_KNOWN'
            ? 'SentinelIQ: links scored; at least one is on the disclosed allowlist (model answer still shown on hover).'
            : 'SentinelIQ: scored links look benign to V3 (URL text only).';
    paintBanner({ worst, text });
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      scanOpenMessage().catch((e) => console.info('[SentinelIQ] email scan error', String(e)));
    }, DEBOUNCE_MS);
  }

  const start = () => {
    schedule();
    const target =
      document.querySelector('.AO') ||
      document.querySelector('[role="main"]') ||
      document.body;
    if (target) {
      new MutationObserver(() => schedule()).observe(target, { childList: true, subtree: true });
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else setTimeout(start, 500);
})();
