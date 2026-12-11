/**
 * Service worker: V3 URL scans against the local URLens backend, result cache, badges.
 * It labels pages and links; it never blocks or redirects navigation.
 */
import {
  DEFAULT_API,
  DEFAULT_DASHBOARD,
  allowedBackendOrigin,
  cacheKey,
  isBypassedUrl,
  isBrowserInternal,
  isCacheEntryFresh,
  syntheticBypass,
  syntheticError,
  trimCache,
} from './shared/utils.js';

const SETTINGS_KEY = 'urlens_backend_url';
const HISTORY_KEY = 'urlens_history';
const LAST_BY_TAB = 'urlens_last_by_tab';

let memoryCache = {};
let backendBase = DEFAULT_API;

async function loadState() {
  const data = await chrome.storage.local.get([SETTINGS_KEY]);
  const raw = data[SETTINGS_KEY];
  backendBase = typeof raw === 'string' && allowedBackendOrigin(raw) ? raw.replace(/\/$/, '') : DEFAULT_API;
}

loadState();
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[SETTINGS_KEY]) return;
  const v = changes[SETTINGS_KEY].newValue;
  backendBase = typeof v === 'string' && allowedBackendOrigin(v) ? v.replace(/\/$/, '') : DEFAULT_API;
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
  memoryCache[cacheKey(url)] = { result, ts: Date.now() };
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

/** explain=true is a full scan (segment SHAP + AI wording); false is a quick class-only scan. */
async function analyzeUrl(url, { explain = false } = {}) {
  if (isBypassedUrl(url)) return syntheticBypass(url);

  const cached = getCached(url);
  if (cached && (!explain || cached.v3?.explained)) return cached;

  const body = new FormData();
  body.append('content', url);
  body.append('explain', explain ? 'true' : 'false');

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), explain ? 75000 : 30000);
  try {
    const res = await fetch(`${backendBase}/api/v1/analyze`, { method: 'POST', body, signal: ctrl.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return syntheticError(typeof data.detail === 'string' ? data.detail : `HTTP ${res.status}`);
    }
    putCache(url, data);
    await pushHistory(url, data);
    return data;
  } catch (e) {
    return syntheticError(
      e.name === 'AbortError'
        ? 'Scan timed out. Is the URLens backend running?'
        : 'Backend not reachable. Start it on the configured host (see demo/README.md).',
    );
  } finally {
    clearTimeout(timer);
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
  const result = await analyzeUrl(tab.url, { explain: true });
  await rememberTabResult(tabId, tab.url, result);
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
        const result = await analyzeUrl(url, { explain: Boolean(msg.explain) });
        if (msg.remember && tabId != null) await rememberTabResult(tabId, url, result);
        return { result };
      }
      case 'SCAN_PAGE': {
        const url = String(msg.url || sender.tab?.url || '');
        const result = await analyzeUrl(url, { explain: true });
        await rememberTabResult(tabId, url, result);
        return { result };
      }
      case 'GET_TAB_RESULT': {
        const data = await chrome.storage.session.get(LAST_BY_TAB).catch(() => ({}));
        const map = data[LAST_BY_TAB] || {};
        return map[String(msg.tabId ?? tabId ?? '')] || null;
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
          return { ok: res.ok, health: await res.json(), backendUrl: backendBase };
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

chrome.alarms.create('urlens_keepalive', { periodInMinutes: 4 });
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'urlens_keepalive') loadState();
});
