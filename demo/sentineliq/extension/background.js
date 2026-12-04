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
    case 'WELL_KNOWN':
      return { text: 'OK', color: '#0ea5e9' };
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

async function analyzeUrl(url, { explain = false, tabId = null } = {}) {
  if (isWhitelisted(url, whitelist)) {
    const r = {
      ...syntheticBypass(url),
      verdict: 'BENIGN',
      explanation: 'Temporarily allowed for one hour after you chose Proceed anyway.',
      action: 'Session allow is scoped to this URL and expires automatically.',
      detection_mode: 'session_whitelist',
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

  const cached = getCached(url);
  if (cached && (!explain || cached.v3?.explained)) {
    return cached;
  }

  const body = new FormData();
  body.append('threat_type', 'url');
  body.append('content', url);
  body.append('explain', explain ? 'true' : 'false');

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), explain ? 60000 : 30000);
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

function blockedPageUrl(dest, result) {
  const q = new URLSearchParams({
    url: dest,
    verdict: result.verdict || 'MALICIOUS',
    risk: String(result.risk_score ?? ''),
    class: result.v3?.predicted_class || '',
    explanation: (result.explanation || '').slice(0, 800),
    action: (result.action || '').slice(0, 400),
  });
  return chrome.runtime.getURL(`blocked.html?${q.toString()}`);
}

async function maybeBlockTab(tabId, url, result) {
  if (!shouldBlock(result) || isWhitelisted(url, whitelist)) return false;
  intercepted.add(tabId);
  try {
    await chrome.tabs.update(tabId, { url: blockedPageUrl(url, result) });
  } catch {
    return false;
  }
  return true;
}

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status !== 'complete' || !tab?.url) return;
  if (isBrowserInternal(tab.url)) {
    await setBadge(tabId, syntheticBypass(tab.url));
    return;
  }
  if (tab.url.startsWith(chrome.runtime.getURL(''))) return;

  await setBadge(tabId, { verdict: 'PENDING' });
  const result = await analyzeUrl(tab.url, { explain: true, tabId });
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
    try {
      await chrome.tabs.update(tabId, { url: blockedPageUrl(url, cached) });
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
        const result = await analyzeUrl(url, { explain, tabId });
        if (msg.remember && tabId != null) await rememberTabResult(tabId, url, result);
        return { result };
      }
      case 'SCAN_PAGE': {
        const url = String(msg.url || sender.tab?.url || '');
        const result = await analyzeUrl(url, { explain: true, tabId });
        await rememberTabResult(tabId, url, result);
        if (result.verdict === 'MALICIOUS') await maybeBlockTab(tabId, url, result);
        return { result };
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
