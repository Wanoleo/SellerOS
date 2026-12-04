// Dependency-free runtime checks while npm installation is unavailable.
// Node 26: node --test scripts/core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { money, toPaisa } from '../src/lib/money.ts';
import { ApiClient, ApiError } from '../src/lib/api.ts';

test('money preserves exact paisa including the maximum safe integer', () => {
  assert.equal(money(1234567), 'Rs 12,345.67');
  assert.equal(money(-1), '−Rs 0.01');
  assert.equal(toPaisa('0.29'), 29);
  assert.equal(toPaisa('90071992547409.91'), Number.MAX_SAFE_INTEGER);
  for (const value of ['1e3', '-1', '0.001', 'NaN', '', '1,000', '90071992547409.92']) assert.throws(() => toPaisa(value));
  assert.throws(() => money(0.1));
});
test('bearer headers, tenant encoding and private responses', async () => {
  const previous = globalThis.fetch;
  let url; let options;
  globalThis.fetch = async (u, o) => { url = u; options = o; return new Response('{}'); };
  try {
    await new ApiClient('http://localhost:8000', 'seller/a', async () => 'private-token').request('/orders');
    assert.equal(url, 'http://localhost:8000/sellers/seller%2Fa/orders');
    assert.equal(options.headers.Authorization, 'Bearer private-token');
    assert.equal(options.cache, 'no-store');
    assert.ok(!url.includes('private-token'));
  } finally { globalThis.fetch = previous; }
});
test('ambiguous mutations retain their key; success releases it', async () => {
  const previous = globalThis.fetch; const keys = [];
  globalThis.fetch = async (u, o) => { keys.push(o.headers['Idempotency-Key']); if (keys.length === 1) throw new TypeError('network'); return new Response('{}'); };
  try {
    const client = new ApiClient('http://localhost:8000', 's', async () => 'token');
    const payload = { method: 'POST', body: { expected_version: 3 } };
    await assert.rejects(client.request('/orders/o/approve-dispatch', payload), ApiError);
    await client.request('/orders/o/approve-dispatch', payload);
    await client.request('/orders/o/approve-dispatch', payload);
    assert.equal(keys[0], keys[1]); assert.notEqual(keys[1], keys[2]);
  } finally { globalThis.fetch = previous; }
});
test('version conflict is returned without automatic resubmission', async () => {
  const previous = globalThis.fetch; let requests = 0;
  globalThis.fetch = async () => { requests++; return new Response(JSON.stringify({ code: 'version_conflict', message: 'Refresh', request_id: 'r-1' }), { status: 409 }); };
  try {
    await assert.rejects(new ApiClient('http://localhost:8000', 's', async () => 't').request('/orders/o/dispatch', { method: 'POST', body: { expected_version: 1 } }), error => error.status === 409 && error.requestId === 'r-1');
    assert.equal(requests, 1);
  } finally { globalThis.fetch = previous; }
});
test('paths cannot escape seller scope', async () => {
  const client = new ApiClient('http://localhost:8000', 's', async () => 't');
  for (const path of ['https://external.invalid', '//external.invalid', '/../other']) await assert.rejects(client.request(path));
});

test('encoded traversal is rejected before obtaining a token or sending a request', async () => {
  let tokens = 0;
  const client = new ApiClient('http://localhost:8000', 's', async () => { tokens++; return 't'; });
  for (const path of ['/orders/%2e%2e/%2e%2e/other', '/orders/.%2E/other', '/orders/%252e%252e/other', '/orders\\other', '/orders#fragment', '/orders\n/other']) {
    await assert.rejects(client.request(path), /Invalid seller API path/);
  }
  assert.equal(tokens, 0);
});

test('non-JSON gateway errors keep their status and do not display raw server text', async () => {
  const previous = globalThis.fetch;
  const keys = [];
  globalThis.fetch = async (url, options) => {
    keys.push(options.headers['Idempotency-Key']);
    return new Response('<html>private gateway diagnostics</html>', { status: 503, headers: { 'X-Request-ID': 'gateway-request' } });
  };
  try {
    const client = new ApiClient('http://localhost:8000', 's', async () => 't');
    for (let attempt = 0; attempt < 2; attempt++) {
      await assert.rejects(client.request('/orders', { method: 'POST', body: { confirmed: true } }), error => error instanceof ApiError && error.status === 503 && error.requestId === 'gateway-request' && !error.message.includes('private gateway'));
    }
    assert.equal(keys[0], keys[1]);
  } finally { globalThis.fetch = previous; }
});

test('null JSON errors and empty successful responses are handled without a network error', async () => {
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('null', { status: 403 });
    const client = new ApiClient('http://localhost:8000', 's', async () => 't');
    await assert.rejects(client.request('/orders'), error => error instanceof ApiError && error.status === 403);
    globalThis.fetch = async () => new Response(null, { status: 204 });
    assert.equal(await client.request('/orders', { method: 'DELETE' }), undefined);
  } finally { globalThis.fetch = previous; }
});

test('binary receipts use raw bytes and retain their key across ambiguous retries', async () => {
  const previous = globalThis.fetch; const calls = [];
  globalThis.fetch = async (url, options) => { calls.push({ url, options }); if (calls.length === 1) throw new TypeError('network'); return new Response('{}'); };
  try {
    const client = new ApiClient('http://localhost:8000', 's', async () => 't');
    const file = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
    await assert.rejects(client.request('/evidence', { method: 'POST', binary: file }), ApiError);
    await client.request('/evidence', { method: 'POST', binary: file });
    assert.equal(calls[0].options.body, file);
    assert.equal(calls[0].options.headers['Content-Type'], 'image/png');
    assert.equal(calls[0].options.headers['Idempotency-Key'], calls[1].options.headers['Idempotency-Key']);
    assert.equal(calls[0].options.headers.Authorization, 'Bearer t');
  } finally { globalThis.fetch = previous; }
});
