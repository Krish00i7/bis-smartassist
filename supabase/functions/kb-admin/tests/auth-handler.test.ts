import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_ORIGIN,
  call,
  issueList,
  makeHarness,
} from './helpers.ts';

test('unauthenticated request is rejected with 401', async () => {
  const harness = makeHarness();
  const res = await call(harness.handler, {
    token: null,
    body: { action: 'sources.list', payload: {} },
  });
  assert.equal(res.status, 401);
  assert.equal((res.body.error as Record<string, unknown>).code, 'UNAUTHENTICATED');
  assert.equal(harness.authCalls.length, 0);
});

test('malformed authorization header is rejected with 401', async () => {
  const harness = makeHarness();
  const req = new Request('https://functions.example.test/kb-admin', {
    method: 'POST',
    headers: {
      authorization: 'Basic abc',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ action: 'sources.list', payload: {} }),
  });
  const res = await harness.handler(req);
  assert.equal(res.status, 401);
  const body = (await res.json()) as Record<string, unknown>;
  assert.equal((body.error as Record<string, unknown>).code, 'UNAUTHENTICATED');
});

test('invalid token is rejected with 401', async () => {
  const harness = makeHarness();
  const res = await call(harness.handler, {
    token: 'invalid-token',
    body: { action: 'sources.list', payload: {} },
  });
  assert.equal(res.status, 401);
  assert.equal((res.body.error as Record<string, unknown>).code, 'INVALID_TOKEN');
});

test('auth service failure returns a safe 503 and never echoes the token', async () => {
  const harness = makeHarness();
  const res = await call(harness.handler, {
    token: 'throw-token',
    body: { action: 'sources.list', payload: {} },
  });
  assert.equal(res.status, 503);
  assert.equal((res.body.error as Record<string, unknown>).code, 'AUTH_UNAVAILABLE');
  assert.equal(res.text.includes('throw-token'), false);
  assert.equal(harness.logs.some((entry) => entry.event === 'kb_admin_auth_unavailable'), true);
  assert.equal(JSON.stringify(harness.logs).includes('throw-token'), false);
});

test('ordinary user, missing profile and signup metadata are denied with 403', async () => {
  const harness = makeHarness();
  for (const token of ['user-token', 'metadata-admin-token', 'noprofile-token']) {
    const res = await call(harness.handler, {
      token,
      body: { action: 'sources.list', payload: {} },
    });
    assert.equal(res.status, 403, token);
    assert.equal((res.body.error as Record<string, unknown>).code, 'FORBIDDEN', token);
  }
});

test('admin role from profiles is accepted, including mixed case and spaces', async () => {
  const harness = makeHarness({ profileRole: ' Admin ' });
  const res = await call(harness.handler, {
    body: { action: 'sources.list', payload: {} },
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.deepEqual((res.body.data as Record<string, unknown>).sources, []);
});

test('role lookup failure returns a safe 500 without database details', async () => {
  const harness = makeHarness();
  harness.store.failProfileLookup = true;
  const res = await call(harness.handler, {
    body: { action: 'sources.list', payload: {} },
  });
  assert.equal(res.status, 500);
  assert.equal((res.body.error as Record<string, unknown>).code, 'AUTHORIZATION_CHECK_FAILED');
  assert.equal(res.text.includes('08006'), false);
  assert.equal(harness.logs.some((entry) => entry.event === 'kb_admin_role_lookup_failed'), true);
});

test('CORS: preflight and responses allow only configured origins', async () => {
  const harness = makeHarness();
  const preflight = await call(harness.handler, {
    method: 'OPTIONS',
    origin: ALLOWED_ORIGIN,
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN);
  assert.equal(preflight.headers.get('access-control-allow-methods'), 'POST, OPTIONS');

  const blockedPreflight = await call(harness.handler, {
    method: 'OPTIONS',
    origin: 'https://evil.example.test',
  });
  assert.equal(blockedPreflight.status, 403);
  assert.equal(blockedPreflight.headers.get('access-control-allow-origin'), null);

  const blockedPost = await call(harness.handler, {
    origin: 'https://evil.example.test',
    body: { action: 'sources.list', payload: {} },
  });
  assert.equal(blockedPost.status, 403);
  assert.equal((blockedPost.body.error as Record<string, unknown>).code, 'ORIGIN_NOT_ALLOWED');
  assert.equal(harness.authCalls.length, 0);

  const allowed = await call(harness.handler, {
    origin: ALLOWED_ORIGIN,
    body: { action: 'sources.list', payload: {} },
  });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN);
  assert.equal(allowed.headers.get('cache-control'), 'no-store');
  assert.equal(allowed.headers.get('x-content-type-options'), 'nosniff');
});

test('method, content type, body size and JSON envelope validation', async () => {
  const harness = makeHarness();
  const get = await call(harness.handler, { method: 'GET', token: null });
  assert.equal(get.status, 405);
  assert.equal((get.body.error as Record<string, unknown>).code, 'METHOD_NOT_ALLOWED');

  const wrongType = await call(harness.handler, {
    contentType: 'text/plain',
    body: { action: 'sources.list', payload: {} },
  });
  assert.equal(wrongType.status, 415);

  const badJson = await call(harness.handler, { rawBody: '{not json' });
  assert.equal(badJson.status, 400);
  assert.equal((badJson.body.error as Record<string, unknown>).code, 'INVALID_JSON');

  const arrayBody = await call(harness.handler, { rawBody: '[]' });
  assert.equal(arrayBody.status, 400);
  assert.equal((arrayBody.body.error as Record<string, unknown>).code, 'INVALID_REQUEST');

  const unknownAction = await call(harness.handler, {
    body: { action: 'sources.drop_everything', payload: {} },
  });
  assert.equal(unknownAction.status, 400);
  assert.equal((unknownAction.body.error as Record<string, unknown>).code, 'UNKNOWN_ACTION');

  const extraEnvelope = await call(harness.handler, {
    body: { action: 'sources.list', payload: {}, extra: true },
  });
  assert.equal(extraEnvelope.status, 400);
  assert.equal((extraEnvelope.body.error as Record<string, unknown>).code, 'INVALID_PAYLOAD');

  const huge = await call(harness.handler, {
    rawBody: JSON.stringify({ action: 'sources.list', payload: { pad: 'x'.repeat(40000) } }),
  });
  assert.equal(huge.status, 413);
  assert.equal((huge.body.error as Record<string, unknown>).code, 'PAYLOAD_TOO_LARGE');

  const unknownField = await call(harness.handler, {
    body: { action: 'sources.list', payload: { limit: 1 } },
  });
  assert.equal(unknownField.status, 400);
  assert.equal(issueList(unknownField.body)[0]?.code, 'UNKNOWN_FIELD');
});

test('safe error handling hides database errors and never logs request details', async () => {
  const harness = makeHarness();
  harness.store.failListSources = true;
  const res = await call(harness.handler, {
    token: 'admin-token',
    body: { action: 'sources.list', payload: {} },
  });
  assert.equal(res.status, 500);
  assert.equal((res.body.error as Record<string, unknown>).code, 'INTERNAL_ERROR');
  assert.equal(res.text.includes('42P01'), false);
  assert.equal(res.text.includes('relation'), false);
  const logText = JSON.stringify(harness.logs);
  assert.equal(logText.includes('admin-token'), false);
  assert.equal(harness.logs.some((entry) => entry.event === 'kb_admin_db_error'), true);
  assert.equal(harness.logs.some((entry) => entry.operation === 'listSources'), true);
});
