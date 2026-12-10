/**
 * Service worker: V3 URL scans, cache, whitelist, badges, navigation intercept.
 * Only threat_type=url against the local research backend.
 */
import {
  BLOCK_RISK_THRESHOLD,
  CACHE_TTL_MS,
  DEFAULT_API,
  DEFAULT_DASHBOARD,
  allowedBackendOrigin,
  cacheKey,
  isBypassedUrl,
  isBrowserInternal,
  isCacheEntryFresh,
  isWhitelisted,
  normalizeUrl,
  pruneWhitelist,
  shouldBlock,
  syntheticBypass,
  syntheticError,
  trimCache,
  WHITELIST_TTL_MS,
} from './shared/utils.js';

const SETTINGS_KEY = 'siq_backend_url';
const WHITELIST_KEY = 'siq_whitelist';
const HISTORY_KEY = 'siq_history';
const LAST_BY_TAB = 'siq_last_by_tab';
const LAST_BLOCK = 'siq_last_block';

let memoryCache = {};
let whitelist = {};
let backendBase = DEFAULT_API;
let intercepted = new Set();

async function loadState() {
  const data = await chrome.storage.local.get([SETTINGS_KEY, WHITELIST_KEY]);
  const raw = data[SETTINGS_KEY];
  if (typeof raw === 'string' && allowedBackendOrigin(raw)) {
    backendBase = raw.replace(/\/$/, '');
  } else {
    backendBase = DEFAULT_API;
  }
  whitelist = pruneWhitelist(data[WHITELIST_KEY] || {});
}

loadState();
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes[SETTINGS_KEY]) {
    const v = changes[SETTINGS_KEY].newValue;
    backendBase = typeof v === 'string' && allowedBackendOrigin(v) ? v.replace(/\/$/, '') : DEFAULT_API;
  }
  if (changes[WHITELIST_KEY]) {
    whitelist = pruneWhitelist(changes[WHITELIST_KEY].newValue || {});
  }
});

function badgeFor(result) {
  if (!result) return { text: '?', color: '#71717a' };
  switch (result.verdict) {
    case 'MALICIOUS':
      return { text: '!', color: '#e11d48' };
    case 'BENIGN':
      return { text: 'OK', color: '#10b981' };
    case 'BYPASSED':
      return { text: '—', color: '#71717a' };
    case 'ERROR':
      return { text: 'ERR', color: '#f59e0b' };
    default:
      return { text: '…', color: '#6366f1' };
  }
}

async function setBadge(tabId, result) {
  if (tabId == null) return;
  const b = badgeFor(result);
  try {
    await chrome.action.setBadgeText({ tabId, text: b.text });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: b.color });
  } catch {
    /* tab may be gone */
  }
}

function getCached(url) {
  const key = cacheKey(url);
  const entry = memoryCache[key];
  if (!isCacheEntryFresh(entry)) {
    if (entry) delete memoryCache[key];
    return null;
  }
  return entry.result;
}

function putCache(url, result) {
  if (!result || result.verdict === 'ERROR' || result.verdict === 'BYPASSED') return;
  const key = cacheKey(url);
  memoryCache[key] = { result, ts: Date.now() };
  trimCache(memoryCache);
}

async function rememberTabResult(tabId, url, result) {
  if (tabId == null) return;
  const data = await chrome.storage.session.get(LAST_BY_TAB).catch(() => ({}));
  const map = data[LAST_BY_TAB] || {};
  map[String(tabId)] = { url, result, ts: Date.now() };
  await chrome.storage.session.set({ [LAST_BY_TAB]: map }).catch(() => {});
  await setBadge(tabId, result);
  try {
    chrome.runtime.sendMessage({ type: 'PAGE_RESULT', url, result, tabId });
  } catch {
    /* popup may be closed */
  }
}

async function pushHistory(url, result) {
  if (!result || result.verdict === 'BYPASSED' || result.verdict === 'ERROR') return;
  const data = await chrome.storage.local.get(HISTORY_KEY);
  const list = Array.isArray(data[HISTORY_KEY]) ? data[HISTORY_KEY] : [];
  list.unshift({
    url,
    verdict: result.verdict,
    predicted_class: result.v3?.predicted_class || null,
    risk_score: result.risk_score,
    ts: Date.now(),
  });
  await chrome.storage.local.set({ [HISTORY_KEY]: list.slice(0, 50) });
}

async function analyzeUrl(url, { explain = false, polish = false, tabId = null } = {}) {
  if (isWhitelisted(url, whitelist)) {
    const r = {
      ...syntheticBypass(url),
      verdict: 'BENIGN',
      explanation: 'Temporarily allowed for one hour after you chose Proceed anyway.',
      action: 'Session allow is scoped to this URL and expires automatically.',
      detection_mode: 'session_whitelist',
      narration_mode: 'offline_template',
      public_briefing: {
        summary: 'You allowed this URL for one hour.',
        noticed: ['Session allow does not change the model score.'],
        advice: 'Session allow is scoped to this URL and expires automatically.',
        disclaimer: 'Research demo: URL text only.',
      },
      v3: {
        input: url,
        cleaned: normalizeUrl(url),
        predicted_class: 'allowed',
        probabilities: {},
        allowlist_match: null,
        explained: false,
        parts: [],
      },
    };
    return r;
  }
  if (isBypassedUrl(url)) {
    return syntheticBypass(url);
  }

  const wantPolish = Boolean(explain && polish);
  const cached = getCached(url);
  if (cached && (!explain || cached.v3?.explained)) {
    if (!wantPolish) return cached;
    if (cached.narration_mode === 'llm_polish') return cached;
    // Need polish but cache is offline-only — fall through to analyze with polish=true
  }

  const body = new FormData();
  body.append('threat_type', 'url');
  body.append('content', url);
  body.append('explain', explain ? 'true' : 'false');
  body.append('polish', wantPolish ? 'true' : 'false');

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), wantPolish ? 75000 : explain ? 60000 : 30000);
  try {
    const res = await fetch(`${backendBase}/api/v1/analyze`, {
      method: 'POST',
      body,
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = typeof data.detail === 'string' ? data.detail : `HTTP ${res.status}`;
      return syntheticError(detail);
    }
    putCache(url, data);
    await pushHistory(url, data);
    return data;
  } catch (e) {
    const msg =
      e.name === 'AbortError'
        ? 'Scan timed out. Is the V3 backend running?'
        : 'Backend not reachable. Start it on the configured host (see demo/README.md).';
    return syntheticError(msg);
  } finally {
    clearTimeout(timer);
  }
}

async function storeBlockResult(dest, result) {
  await chrome.storage.session
    .set({ [LAST_BLOCK]: { url: dest, result, ts: Date.now() } })
    .catch(() => {});
}

function blockedPageUrl(dest) {
  const q = new URLSearchParams({ url: dest });
  return chrome.runtime.getURL(`blocked.html?${q.toString()}`);
}

async function maybeBlockTab(tabId, url, result) {
  if (!shouldBlock(result) || isWhitelisted(url, whitelist)) return false;
  intercepted.add(tabId);
  await storeBlockResult(url, result);
  try {
    await chrome.tabs.update(tabId, { url: blockedPageUrl(url) });
  } catch {
    return false;
  }
  return true;
}

async function narrateResult(result) {
  const pb = result?.public_briefing_offline || result?.public_briefing;
  if (!pb?.summary) return { ok: false, error: 'No public briefing to polish.' };
  const v3 = result.v3 || {};
  const parts = Array.isArray(v3.parts)
    ? [...v3.parts]
        .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect))
        .slice(0, 3)
        .map((p) => ({ text: p.text, effect: p.effect }))
    : [];
  const payload = {
    verdict: result.verdict || '',
    predicted_class: v3.predicted_class || '',
    confidence: result.confidence || 0,
    risk_score: result.risk_score || 0,
    risk_band: result.risk_band || '',
    allowlist_match: v3.allowlist_match || null,
    top_parts: parts,
    public_briefing: pb,
  };
  try {
    const res = await fetch(`${backendBase}/api/v1/narrate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: typeof data.detail === 'string' ? data.detail : `HTTP ${res.status}` };
    }
    const next = {
      ...result,
      public_briefing_offline: data.public_briefing_offline || pb,
      public_briefing: data.public_briefing,
      narration_mode: data.narration_mode || 'llm_polish',
      explanation: [data.public_briefing?.summary, ...(data.public_briefing?.noticed || []), data.public_briefing?.advice]
        .filter(Boolean)
        .join(' '),
      action: data.public_briefing?.advice || result.action,
    };
    if (result.v3?.input || result.v3?.cleaned) {
      putCache(result.v3.input || result.v3.cleaned, next);
    }
    return { ok: true, result: next };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status !== 'complete' || !tab?.url) return;
  if (isBrowserInternal(tab.url)) {
    await setBadge(tabId, syntheticBypass(tab.url));
    return;
  }
  if (tab.url.startsWith(chrome.runtime.getURL(''))) return;

  await setBadge(tabId, { verdict: 'PENDING' });
  const result = await analyzeUrl(tab.url, { explain: true, polish: true, tabId });
  await rememberTabResult(tabId, tab.url, result);
  if (result.verdict === 'MALICIOUS') {
    await maybeBlockTab(tabId, tab.url, result);
  }
});

chrome.webNavigation.onBeforeNavigate.addListener(async (details) => {
  if (details.frameId !== 0) return;
  const { tabId, url } = details;
  if (!url || isBypassedUrl(url) || isWhitelisted(url, whitelist)) return;
  if (intercepted.has(tabId)) {
    intercepted.delete(tabId);
    return;
  }
  const cached = getCached(url);
  if (cached && shouldBlock(cached)) {
    intercepted.add(tabId);
    await storeBlockResult(url, cached);
    try {
      await chrome.tabs.update(tabId, { url: blockedPageUrl(url) });
    } catch {
      /* ignore */
    }
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
    sendResponse({ ok: false, error: 'invalid message' });
    return false;
  }

  const tabId = sender.tab?.id ?? msg.tabId ?? null;

  const run = async () => {
    switch (msg.type) {
      case 'SCAN_URL': {
        const url = String(msg.url || '');
        const explain = Boolean(msg.explain);
        const polish = msg.polish == null ? explain : Boolean(msg.polish);
        const result = await analyzeUrl(url, { explain, polish, tabId });
        if (msg.remember && tabId != null) await rememberTabResult(tabId, url, result);
        return { result };
      }
      case 'SCAN_PAGE': {
        const url = String(msg.url || sender.tab?.url || '');
        const result = await analyzeUrl(url, { explain: true, polish: true, tabId });
        await rememberTabResult(tabId, url, result);
        if (result.verdict === 'MALICIOUS') await maybeBlockTab(tabId, url, result);
        return { result };
      }
      case 'GET_BLOCK_RESULT': {
        const data = await chrome.storage.session.get(LAST_BLOCK).catch(() => ({}));
        return data[LAST_BLOCK] || null;
      }
      case 'STORE_BLOCK': {
        const url = String(msg.url || '');
        if (!url || !msg.result) return { ok: false };
        await storeBlockResult(url, msg.result);
        return { ok: true };
      }
      case 'NARRATE': {
        const result = msg.result;
        if (!result) return { ok: false, error: 'missing result' };
        const out = await narrateResult(result);
        if (out.ok && msg.remember && tabId != null) {
          await rememberTabResult(tabId, result.v3?.input || msg.url || '', out.result);
        }
        if (out.ok && msg.updateBlock) {
          await storeBlockResult(result.v3?.input || msg.url || '', out.result);
        }
        return out;
      }
      case 'GET_TAB_RESULT': {
        const data = await chrome.storage.session.get(LAST_BY_TAB).catch(() => ({}));
        const map = data[LAST_BY_TAB] || {};
        const id = String(msg.tabId ?? tabId ?? '');
        return map[id] || null;
      }
      case 'GET_SETTINGS':
        return { backendUrl: backendBase, dashboardUrl: DEFAULT_DASHBOARD };
      case 'SET_SETTINGS': {
        const next = String(msg.backendUrl || '').trim().replace(/\/$/, '');
        if (!allowedBackendOrigin(next)) {
          return { ok: false, error: 'Backend must be http://127.0.0.1 or http://localhost.' };
        }
        await chrome.storage.local.set({ [SETTINGS_KEY]: next });
        backendBase = next;
        return { ok: true, backendUrl: backendBase };
      }
      case 'WHITELIST_AND_NAVIGATE': {
        const url = String(msg.url || '');
        const key = normalizeUrl(url);
        if (!key) return { ok: false };
        whitelist = pruneWhitelist(whitelist);
        whitelist[key] = { expires: Date.now() + WHITELIST_TTL_MS };
        await chrome.storage.local.set({ [WHITELIST_KEY]: whitelist });
        const ck = cacheKey(url);
        delete memoryCache[ck];
        const targetTab = msg.tabId ?? tabId;
        if (targetTab != null) {
          intercepted.add(targetTab);
          await chrome.tabs.update(targetTab, { url });
        }
        return { ok: true };
      }
      case 'GET_HISTORY': {
        const data = await chrome.storage.local.get(HISTORY_KEY);
        return { history: data[HISTORY_KEY] || [] };
      }
      case 'CLEAR_HISTORY': {
        await chrome.storage.local.set({ [HISTORY_KEY]: [] });
        return { ok: true };
      }
      case 'HEALTH': {
        try {
          const res = await fetch(`${backendBase}/api/v1/health`, { signal: AbortSignal.timeout(5000) });
          const h = await res.json();
          return { ok: res.ok, health: h, backendUrl: backendBase };
        } catch {
          return { ok: false, backendUrl: backendBase };
        }
      }
      default:
        return { ok: false, error: `unknown type ${msg.type}` };
    }
  };

  run().then(sendResponse).catch((e) => sendResponse({ ok: false, error: String(e) }));
  return true;
});

chrome.alarms.create('siq_keepalive', { periodInMinutes: 4 });
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'siq_keepalive') loadState();
});
