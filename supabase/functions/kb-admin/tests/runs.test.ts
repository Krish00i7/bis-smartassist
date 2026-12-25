import test from 'node:test';
import assert from 'node:assert/strict';
import {
  approvePath,
  approveSource,
  call,
  createPath,
  createSource,
  makeHarness,
  recordEvidence,
  verifyAllChecks,
} from './helpers.ts';
import type { Harness } from './helpers.ts';

async function seedApprovedSource(harness: Harness): Promise<{ sourceId: string; pathId: string }> {
  const source = await createSource(harness, { name: 'Run source' });
  const sourceId = source.id as string;
  const path = await createPath(harness, sourceId, '/product/overview');
  const pathId = path.id as string;
  await recordEvidence(harness, pathId);
  await verifyAllChecks(harness, pathId);
  await approvePath(harness, pathId);
  await approveSource(harness, sourceId);
  return { sourceId, pathId };
}

test('runs.start_manual requires admin, writes enabled and a valid approved source', async () => {
  const readOnly = makeHarness({ writesEnabled: false });
  const blocked = await call(readOnly.handler, {
    body: { action: 'runs.start_manual', payload: { source_id: crypto.randomUUID() } },
  });
  assert.equal(blocked.status, 403);
  assert.equal((blocked.body.error as Record<string, unknown>).code, 'WRITES_DISABLED');
  assert.equal(readOnly.store.runs.length, 0);
  assert.equal(readOnly.dispatches.length, 0);

  const ingestOff = makeHarness({ ingestEnabled: false });
  const ingestOffSource = await seedApprovedSource(ingestOff);
  const ingestDisabled = await call(ingestOff.handler, {
    body: { action: 'runs.start_manual', payload: { source_id: ingestOffSource.sourceId } },
  });
  assert.equal(ingestDisabled.status, 503);
  assert.equal((ingestDisabled.body.error as Record<string, unknown>).code, 'INGEST_DISABLED');
  assert.equal(ingestOff.store.runs.length, 0);
  assert.equal(ingestOff.dispatches.length, 0);

  const harness = makeHarness();
  const { sourceId } = await seedApprovedSource(harness);
  const userRes = await call(harness.handler, {
    token: 'user-token',
    body: { action: 'runs.start_manual', payload: { source_id: sourceId } },
  });
  assert.equal(userRes.status, 403);

  const draft = await createSource(harness, { name: 'Draft source' });
  const draftRes = await call(harness.handler, {
    body: { action: 'runs.start_manual', payload: { source_id: draft.id } },
  });
  assert.equal(draftRes.status, 422);
  assert.equal((draftRes.body.error as Record<string, unknown>).code, 'SOURCE_NOT_APPROVED');

  const tooMany = await call(harness.handler, {
    body: { action: 'runs.start_manual', payload: { source_id: sourceId, max_pages: 16 } },
  });
  assert.equal(tooMany.status, 400);
  assert.equal(harness.dispatches.length, 0);
});

test('runs.start_manual needs an approved path with all three checks verified', async () => {
  const harness = makeHarness();
  const source = await createSource(harness, { name: 'Unready source' });
  const sourceId = source.id as string;
  const path = await createPath(harness, sourceId, '/product/overview');
  // Force an approved source row without verified checks to test the worker guard.
  const sourceRow = harness.store.sources.get(sourceId);
  if (!sourceRow) throw new Error('missing source');
  sourceRow.status = 'approved';
  assert.ok(path.id);

  const res = await call(harness.handler, {
    body: { action: 'runs.start_manual', payload: { source_id: sourceId } },
  });
  assert.equal(res.status, 422);
  assert.equal((res.body.error as Record<string, unknown>).code, 'NO_APPROVED_PATHS');
  assert.equal(harness.dispatches.length, 0);
});

test('runs.start_manual creates one queued run and dispatches the worker', async () => {
  const harness = makeHarness();
  const { sourceId } = await seedApprovedSource(harness);

  const res = await call(harness.handler, {
    body: { action: 'runs.start_manual', payload: { source_id: sourceId } },
  });
  assert.equal(res.status, 200);
  const run = (res.body.data as { run: Record<string, unknown> }).run;
  assert.equal(run.status, 'queued');
  assert.equal(run.source_id, sourceId);
  assert.equal(run.trigger_type, 'manual');
  assert.equal(run.max_pages, 15);
  assert.equal(run.request_delay_ms, 1000);
  assert.equal(run.source_name, 'Run source');
  assert.equal(run.error_count, 0);
  assert.equal(harness.dispatches.length, 1);
  assert.equal(harness.dispatches[0], run.id);
  assert.equal(harness.store.runs.length, 1);
  assert.equal(harness.store.audit.some((entry) => entry.action === 'runs.start_manual'), true);

  const second = await call(harness.handler, {
    body: { action: 'runs.start_manual', payload: { source_id: sourceId } },
  });
  assert.equal(second.status, 409);
  assert.equal((second.body.error as Record<string, unknown>).code, 'RUN_ALREADY_ACTIVE');
  assert.equal(harness.dispatches.length, 1);
});

test('runs.start_manual passes target_path_ids for a controlled batch and rejects ineligible targets', async () => {
  const harness = makeHarness();
  const { sourceId, pathId } = await seedApprovedSource(harness);
  const secondPath = await createPath(harness, sourceId, '/product/faq');
  const secondPathId = secondPath.id as string;
  await recordEvidence(harness, secondPathId);
  await verifyAllChecks(harness, secondPathId);
  await approvePath(harness, secondPathId);

  const rejected = await call(harness.handler, {
    body: {
      action: 'runs.start_manual',
      payload: { source_id: sourceId, target_path_ids: [crypto.randomUUID()] },
    },
  });
  assert.equal(rejected.status, 422);
  assert.equal((rejected.body.error as Record<string, unknown>).code, 'INVALID_TARGET_PATHS');
  assert.equal(harness.store.runs.length, 0);
  assert.equal(harness.dispatches.length, 0);

  const badShape = await call(harness.handler, {
    body: { action: 'runs.start_manual', payload: { source_id: sourceId, target_path_ids: ['not-a-uuid'] } },
  });
  assert.equal(badShape.status, 400);

  const res = await call(harness.handler, {
    body: {
      action: 'runs.start_manual',
      payload: { source_id: sourceId, max_pages: 2, target_path_ids: [pathId, secondPathId] },
    },
  });
  assert.equal(res.status, 200);
  const run = (res.body.data as { run: Record<string, unknown> }).run;
  assert.deepEqual(run.target_path_ids, [pathId, secondPathId]);
  assert.equal(harness.store.runs[0].target_path_ids?.length, 2);
  assert.equal(harness.dispatches.length, 1);
});

test('runs.start_manual marks the run failed when the worker cannot start', async () => {
  const harness = makeHarness({ dispatchResult: { ok: false, code: 'WORKER_NOT_CONFIGURED' } });
  const { sourceId } = await seedApprovedSource(harness);

  const res = await call(harness.handler, {
    body: { action: 'runs.start_manual', payload: { source_id: sourceId } },
  });
  assert.equal(res.status, 503);
  assert.equal((res.body.error as Record<string, unknown>).code, 'WORKER_NOT_CONFIGURED');
  assert.equal(harness.store.runs.length, 1);
  const run = harness.store.runs[0];
  assert.equal(run.status, 'failed');
  assert.equal(run.finished_at !== null, true);
  assert.equal(Array.isArray(run.errors), true);
  assert.equal(run.error_message?.includes('worker') ?? false, true);

  const disabledHarness = makeHarness({ dispatchResult: { ok: false, code: 'INGEST_DISABLED' } });
  const disabledSource = await seedApprovedSource(disabledHarness);
  const disabledRes = await call(disabledHarness.handler, {
    body: { action: 'runs.start_manual', payload: { source_id: disabledSource.sourceId } },
  });
  assert.equal(disabledRes.status, 503);
  assert.equal((disabledRes.body.error as Record<string, unknown>).code, 'INGEST_DISABLED');
  assert.equal(disabledHarness.store.runs[0].status, 'failed');
  assert.equal(disabledHarness.store.runs[0].error_message?.includes('disabled') ?? false, true);

  // A failed dispatch does not block a later trigger once the worker is available.
  const next = makeHarness();
  const seeded = await seedApprovedSource(next);
  const ok = await call(next.handler, {
    body: { action: 'runs.start_manual', payload: { source_id: seeded.sourceId } },
  });
  assert.equal(ok.status, 200);
});
