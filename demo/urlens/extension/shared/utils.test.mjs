import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as utils from './utils.js';
import {
  allowedBackendOrigin,
  isBypassedUrl,
  isCacheEntryFresh,
  normalizeUrl,
  syntheticBypass,
  syntheticError,
  trimCache,
  CACHE_TTL_MS,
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
  it('bypasses browser-internal, local and first-party hosts', () => {
    assert.equal(isBypassedUrl('chrome://settings'), true);
    assert.equal(isBypassedUrl('http://127.0.0.1:8000/'), true);
    assert.equal(isBypassedUrl('http://192.168.1.5/x'), true);
    assert.equal(isBypassedUrl('https://urlens.local/'), true);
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

describe('no navigation blocking', () => {
  it('exports no blocking or allow-list helpers', () => {
    for (const name of ['shouldBlock', 'isWhitelisted', 'pruneWhitelist', 'BLOCK_RISK_THRESHOLD']) {
      assert.equal(utils[name], undefined, name);
    }
  });
});

describe('synthetic results', () => {
  it('are never treated as benign', () => {
    assert.equal(syntheticBypass('chrome://x').verdict, 'BYPASSED');
    assert.equal(syntheticError('down').verdict, 'ERROR');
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
