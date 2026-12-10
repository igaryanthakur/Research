/**
 * Shared helpers for the V3 URL research-demo extension.
 * Pure functions — no chrome APIs — so Node can unit-test them.
 */

export const CACHE_TTL_MS = 30 * 60 * 1000;
export const CACHE_MAX = 500;
export const WHITELIST_TTL_MS = 60 * 60 * 1000;
export const BLOCK_RISK_THRESHOLD = 65;
export const DEFAULT_API = 'http://127.0.0.1:8000';
export const DEFAULT_DASHBOARD = 'http://127.0.0.1:5000/dashboard';

const PRIVATE_HOST = /^(localhost|127\.|192\.168\.|10\.|0\.0\.0\.0)/i;

/** Normalize a URL for cache / whitelist keys. */
export function normalizeUrl(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw.trim();
  try {
    s = decodeURIComponent(s);
  } catch {
    /* keep original */
  }
  const hash = s.indexOf('#');
  if (hash >= 0) s = s.slice(0, hash);
  const q = s.indexOf('?');
  if (q >= 0) s = s.slice(0, q);
  s = s.toLowerCase();
  while (s.endsWith('/')) s = s.slice(0, -1);
  return s;
}

export function isBrowserInternal(url) {
  return /^(chrome|chrome-extension|edge|about|devtools|view-source):/i.test(url || '');
}

export function isPrivateOrLocal(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'file:') return true;
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (PRIVATE_HOST.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
    return false;
  } catch {
    return false;
  }
}

/** First-party / research demo hosts that should not be scanned as threats. */
export function isFirstParty(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host === '127.0.0.1' ||
      host === 'localhost' ||
      host.includes('sentineliq')
    );
  } catch {
    return false;
  }
}

/**
 * Structural URL-analysis bypass. Does NOT imply page content is safe —
 * this demo only scores URL text, so bypass means "not scanned".
 */
export function isBypassedUrl(url) {
  if (!url) return true;
  if (isBrowserInternal(url)) return true;
  if (isPrivateOrLocal(url)) return true;
  if (isFirstParty(url)) return true;
  return false;
}

export function cacheKey(url) {
  return `c_${normalizeUrl(url)}`;
}

export function isCacheEntryFresh(entry, now = Date.now(), ttl = CACHE_TTL_MS) {
  if (!entry || typeof entry !== 'object') return false;
  if (entry.verdict === 'ERROR') return false;
  if (typeof entry.ts !== 'number') return false;
  return now - entry.ts < ttl;
}

/** Trim oldest c_* keys when over max. Mutates `store` (plain object of key -> entry). */
export function trimCache(store, max = CACHE_MAX) {
  const keys = Object.keys(store).filter((k) => k.startsWith('c_'));
  if (keys.length <= max) return store;
  keys
    .map((k) => ({ k, ts: store[k]?.ts || 0 }))
    .sort((a, b) => a.ts - b.ts)
    .slice(0, keys.length - max)
    .forEach(({ k }) => {
      delete store[k];
    });
  return store;
}

export function isWhitelisted(url, whitelist, now = Date.now()) {
  const key = normalizeUrl(url);
  if (!key || !whitelist || typeof whitelist !== 'object') return false;
  for (const [stored, meta] of Object.entries(whitelist)) {
    if (!meta || typeof meta.expires !== 'number' || meta.expires <= now) continue;
    if (key === stored || key.startsWith(stored) || stored.startsWith(key)) return true;
  }
  return false;
}

export function pruneWhitelist(whitelist, now = Date.now()) {
  const next = {};
  if (!whitelist) return next;
  for (const [k, meta] of Object.entries(whitelist)) {
    if (meta && typeof meta.expires === 'number' && meta.expires > now) next[k] = meta;
  }
  return next;
}

/**
 * Block navigation only on confirmed MALICIOUS above threshold.
 * Pending / ERROR / BYPASSED / WELL_KNOWN / BENIGN → do not block.
 */
export function shouldBlock(result, threshold = BLOCK_RISK_THRESHOLD) {
  if (!result || typeof result !== 'object') return false;
  if (result.verdict !== 'MALICIOUS') return false;
  const score = Number(result.risk_score);
  if (!Number.isFinite(score)) return false;
  return score >= threshold;
}

export function allowedBackendOrigin(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (host === '127.0.0.1' || host === 'localhost') return true;
    return false;
  } catch {
    return false;
  }
}

export function syntheticBypass(url) {
  return {
    verdict: 'BYPASSED',
    model_verdict: 'BYPASSED',
    confidence: 0,
    risk_score: 0,
    risk_band: 'N/A',
    explanation: 'This address was not sent to the model (browser-internal, local, or first-party).',
    action: 'Not scanned. This is not a benign verdict.',
    narration_mode: 'offline_template',
    public_briefing: {
      summary: 'This address was not sent to the model.',
      noticed: ['Browser-internal, local, or first-party URLs are skipped.'],
      advice: 'Not scanned. This is not a benign verdict.',
      disclaimer: 'Research demo: scores URL text only when a scan runs.',
    },
    shap_features: [],
    detection_mode: 'bypass',
    processing_time_ms: 0,
    v3: {
      input: url,
      cleaned: '',
      predicted_class: 'bypassed',
      probabilities: {},
      allowlist_match: null,
      explained: false,
      parts: [],
    },
  };
}

export function syntheticError(message) {
  const explanation = message || 'Scan failed.';
  return {
    verdict: 'ERROR',
    model_verdict: 'ERROR',
    confidence: 0,
    risk_score: 0,
    risk_band: 'N/A',
    explanation,
    action: 'Retry when the backend is available. A failed scan is never treated as benign.',
    narration_mode: 'offline_template',
    public_briefing: {
      summary: explanation,
      noticed: ['The scan did not complete.'],
      advice: 'Retry when the backend is available. A failed scan is never treated as benign.',
      disclaimer: 'Research demo: scores URL text only.',
    },
    shap_features: [],
    detection_mode: 'error',
    processing_time_ms: 0,
    v3: null,
  };
}
