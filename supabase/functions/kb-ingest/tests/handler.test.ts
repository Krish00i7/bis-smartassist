import test from 'node:test';
import assert from 'node:assert/strict';
import { createKbIngestHandler, constantTimeEqual } from '../handler.ts';
import {
  FakeIngestStore,
  GOOD_HTML,
  ROBOTS_ALLOW_ALL,
  flushScheduled,
  htmlResponse,
  makeApprovedPath,
  makeFetchMock,
  makeRun,
  makeSource,
  makeTestDeps,
} from './ingest-helpers.ts';

const SECRET = 'test-worker-secret-0123456789';

async function callHandler(handler: (req: Request) => Promise<Response>, options: {
  method?: string;
  secret?: string | null;
  body?: unknown;
  rawBody?: string;
  contentType?: string | null;
} = {}) {
  const headers = new Headers();
  const method = options.method ?? 'POST';
  if (options.secret !== null && method !== 'GET') headers.set('x-kb-worker-secret', options.secret ?? SECRET);
  const contentType = options.contentType === undefined ? 'application/json' : options.contentType;
  if (contentType !== null) headers.set('content-type', contentType);
  let body: string | undefined;
  if (method !== 'GET' && method !== 'HEAD') {
    body = options.rawBody !== undefined ? options.rawBody : JSON.stringify(options.body ?? {});
  }
  const res = await handler(new Request('https://functions.example.test/kb-ingest', { method, headers, body }));
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) parsed = JSON.parse(text) as Record<string, unknown>;
  return { status: res.status, body: parsed, text };
}

test('worker secret comparison is constant-time and rejects empty values', () => {
  assert.equal(constantTimeEqual('abc', 'abc'), true);
  assert.equal(constantTimeEqual('abc', 'abd'), false);
  assert.equal(constantTimeEqual('abc', 'abcd'), false);
  assert.equal(constantTimeEqual('', ''), false);
});

test('kb-ingest rejects requests without the worker secret before touching the store', async () => {
  const store = new FakeIngestStore();
  const run = makeRun();
  store.runs.set(run.id, run);
  let storeReads = 0;
  const originalGetRun = store.getRun.bind(store);
  store.getRun = async (id: string) => {
    storeReads += 1;
    return originalGetRun(id);
  };
  const { pinnedFetch } = makeFetchMock({});
  const testDeps = makeTestDeps(store, { pinnedFetch });
  const handler = createKbIngestHandler({ ...testDeps.deps, workerSecret: SECRET });

  const missing = await callHandler(handler, { secret: null, body: { run_id: run.id } });
  assert.equal(missing.status, 401);
  assert.equal((missing.body.error as Record<string, unknown>).code, 'UNAUTHENTICATED');
  assert.equal(missing.text.includes(SECRET), false);

  const wrong = await callHandler(handler, { secret: 'wrong-secret', body: { run_id: run.id } });
  assert.equal(wrong.status, 401);

  const get = await callHandler(handler, { method: 'GET' });
  assert.equal(get.status, 405);
  assert.equal(storeReads, 0);

  const malformed = await callHandler(handler, { rawBody: '{bad json' });
  assert.equal(malformed.status, 400);
  assert.equal((malformed.body.error as Record<string, unknown>).code, 'INVALID_JSON');
  assert.equal(storeReads, 0);
});

test('kb-ingest validates the run body and accepts a queued run in the background', async () => {
  const store = new FakeIngestStore();
  const source = makeSource();
  store.sources.set(source.id, source);
  store.paths.push(makeApprovedPath(source.id, '/product/overview'));
  const run = makeRun({ source_id: source.id });
  store.runs.set(run.id, run);

  const { pinnedFetch } = makeFetchMock({
    ['https://www.bis.gov.in/robots.txt']: () =>
      new Response(ROBOTS_ALLOW_ALL, { headers: { 'content-type': 'text/plain' } }),
    ['https://www.bis.gov.in/product/overview?lang=en']: () => htmlResponse(GOOD_HTML),
  });
  const testDeps = makeTestDeps(store, { pinnedFetch });
  const handler = createKbIngestHandler({ ...testDeps.deps, workerSecret: SECRET });

  const extraField = await callHandler(handler, { body: { run_id: run.id, extra: true } });
  assert.equal(extraField.status, 400);
  assert.equal((extraField.body.error as Record<string, unknown>).code, 'INVALID_PAYLOAD');

  const badId = await callHandler(handler, { body: { run_id: 'not-a-uuid' } });
  assert.equal(badId.status, 400);

  const missingRun = await callHandler(handler, { body: { run_id: crypto.randomUUID() } });
  assert.equal(missingRun.status, 404);
  assert.equal((missingRun.body.error as Record<string, unknown>).code, 'RUN_NOT_FOUND');

  const accepted = await callHandler(handler, { body: { run_id: run.id } });
  assert.equal(accepted.status, 202);
  const data = accepted.body.data as Record<string, unknown>;
  assert.equal(data.accepted, true);
  assert.equal(data.run_id, run.id);
  assert.equal(testDeps.scheduled.length, 1);

  await flushScheduled(testDeps);
  assert.equal(store.runs.get(run.id)?.status, 'succeeded');

  const finished = await callHandler(handler, { body: { run_id: run.id } });
  assert.equal(finished.status, 409);
  assert.equal((finished.body.error as Record<string, unknown>).code, 'RUN_NOT_QUEUED');
});

test('kb-ingest rejects valid worker requests when KB_INGEST_ENABLED is false', async () => {
  const store = new FakeIngestStore();
  const run = makeRun();
  store.runs.set(run.id, run);
  let storeReads = 0;
  const originalGetRun = store.getRun.bind(store);
  store.getRun = async (id: string) => {
    storeReads += 1;
    return originalGetRun(id);
  };
  const { pinnedFetch } = makeFetchMock({});
  const testDeps = makeTestDeps(store, { pinnedFetch, ingestEnabled: false });
  const handler = createKbIngestHandler({ ...testDeps.deps, workerSecret: SECRET });

  const missingSecret = await callHandler(handler, { secret: null, body: { run_id: run.id } });
  assert.equal(missingSecret.status, 401);

  const disabled = await callHandler(handler, { body: { run_id: run.id } });
  assert.equal(disabled.status, 503);
  assert.equal((disabled.body.error as Record<string, unknown>).code, 'INGEST_DISABLED');
  assert.equal(storeReads, 0);
  assert.equal(testDeps.scheduled.length, 0);
  assert.equal(disabled.text.includes(SECRET), false);
});
