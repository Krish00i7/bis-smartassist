import test from 'node:test';
import assert from 'node:assert/strict';
import { call, issueList, makeHarness } from './helpers.ts';

test('documents.embed_pending requires admin, writes enabled and a valid optional limit', async () => {
  const disabled = makeHarness({ writesEnabled: false });
  const denied = await call(disabled.handler, { body: { action: 'documents.embed_pending', payload: {} } });
  assert.equal(denied.status, 403);
  assert.equal((denied.body.error as Record<string, unknown>).code, 'WRITES_DISABLED');

  const harness = makeHarness();
  const user = await call(harness.handler, {
    token: 'user-token',
    body: { action: 'documents.embed_pending', payload: {} },
  });
  assert.equal(user.status, 403);

  const badLimit = await call(harness.handler, {
    body: { action: 'documents.embed_pending', payload: { limit: 500 } },
  });
  assert.equal(badLimit.status, 400);
  const issues = issueList(badLimit.body);
  assert.equal(issues.some((issue) => issue.field === 'limit' && issue.code === 'OUT_OF_RANGE'), true);

  const extra = await call(harness.handler, {
    body: { action: 'documents.embed_pending', payload: { extra: true } },
  });
  assert.equal(extra.status, 400);
  assert.equal(harness.embedDispatches.length, 0);
});

test('documents.embed_pending dispatches the embedding worker and returns counts', async () => {
  const harness = makeHarness({
    embedDispatchResult: {
      ok: true,
      data: { found: 3, embedded: 3, failed: 0, has_more: false },
    },
  });

  const res = await call(harness.handler, {
    body: { action: 'documents.embed_pending', payload: { limit: 10 } },
  });
  assert.equal(res.status, 200);
  const data = res.body.data as { embed: Record<string, unknown> };
  assert.equal(data.embed.found, 3);
  assert.equal(data.embed.embedded, 3);
  assert.deepEqual(harness.embedDispatches, [10]);
});

test('documents.embed_pending maps missing AI configuration to a safe 503', async () => {
  const harness = makeHarness({ embedDispatchResult: { ok: false, code: 'AI_NOT_CONFIGURED' } });
  const res = await call(harness.handler, {
    body: { action: 'documents.embed_pending', payload: {} },
  });
  assert.equal(res.status, 503);
  assert.equal((res.body.error as Record<string, unknown>).code, 'AI_NOT_CONFIGURED');
  assert.equal(res.text.includes('GEMINI_API_KEY') || res.text.includes('AI service'), true);
});
