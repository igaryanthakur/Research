import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  allowedBackendOrigin,
  isBypassedUrl,
  isCacheEntryFresh,
  isWhitelisted,
  normalizeUrl,
  pruneWhitelist,
  shouldBlock,
  trimCache,
  CACHE_TTL_MS,
  WHITELIST_TTL_MS,
} from './utils.js';

describe('normalizeUrl', () => {
  it('strips query hash and trailing slash', () => {
    assert.equal(
      normalizeUrl('HTTPS://Example.COM/path/?q=1#frag'),
      'https://example.com/path',
    );
  });
});

describe('isBypassedUrl', () => {
  it('bypasses browser-internal and localhost', () => {
    assert.equal(isBypassedUrl('chrome://settings'), true);
    assert.equal(isBypassedUrl('http://127.0.0.1:8000/'), true);
    assert.equal(isBypassedUrl('http://192.168.1.5/x'), true);
    assert.equal(isBypassedUrl('https://example.com/login'), false);
  });
});

describe('cache freshness', () => {
  it('rejects ERROR and expired entries', () => {
    const now = 1_000_000;
    assert.equal(isCacheEntryFresh({ verdict: 'ERROR', ts: now }, now), false);
    assert.equal(
      isCacheEntryFresh({ verdict: 'MALICIOUS', ts: now - CACHE_TTL_MS - 1 }, now),
      false,
    );
    assert.equal(
      isCacheEntryFresh({ verdict: 'MALICIOUS', result: {}, ts: now - 1000 }, now),
      true,
    );
  });

  it('trims oldest keys', () => {
    const store = {};
    for (let i = 0; i < 5; i++) store[`c_${i}`] = { ts: i };
    trimCache(store, 3);
    assert.equal(Object.keys(store).length, 3);
    assert.equal(store.c_0, undefined);
    assert.ok(store.c_4);
  });
});

describe('shouldBlock', () => {
  it('blocks only MALICIOUS above threshold', () => {
    assert.equal(shouldBlock({ verdict: 'MALICIOUS', risk_score: 65 }), true);
    assert.equal(shouldBlock({ verdict: 'MALICIOUS', risk_score: 64 }), false);
    assert.equal(shouldBlock({ verdict: 'BENIGN', risk_score: 99 }), false);
    assert.equal(shouldBlock({ verdict: 'ERROR', risk_score: 99 }), false);
    assert.equal(shouldBlock(null), false);
  });
});

describe('whitelist', () => {
  it('honours TTL and prunes expired', () => {
    const now = 5_000_000;
    const wl = {
      'https://evil.example/phish': { expires: now + WHITELIST_TTL_MS },
      'https://old.example': { expires: now - 1 },
    };
    assert.equal(isWhitelisted('https://evil.example/phish/step', wl, now), true);
    assert.equal(isWhitelisted('https://old.example', wl, now), false);
    const pruned = pruneWhitelist(wl, now);
    assert.equal(Object.keys(pruned).length, 1);
  });
});

describe('allowedBackendOrigin', () => {
  it('allows only local http backends', () => {
    assert.equal(allowedBackendOrigin('http://127.0.0.1:8000'), true);
    assert.equal(allowedBackendOrigin('http://localhost:9000'), true);
    assert.equal(allowedBackendOrigin('https://evil.example'), false);
    assert.equal(allowedBackendOrigin('http://192.168.1.2:8000'), false);
  });
});
