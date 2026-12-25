import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_ID,
  approvePath,
  approveSource,
  call,
  createPath,
  createSource,
  makeHarness,
  pathUpdatedAt,
  recordEvidence,
  verifyAllChecks,
} from './helpers.ts';

test('accepted writes append safe audit rows inside the RPC and the Edge adds no duplicate', async () => {
  const harness = makeHarness();
  const source = await createSource(harness, { review_note: 'Internal note only 12345' });
  const path = await createPath(harness, source.id as string, '/product/overview');
  const pathId = path.id as string;
  await recordEvidence(harness, pathId);
  await verifyAllChecks(harness, pathId);
  await approvePath(harness, pathId);
  await approveSource(harness, source.id as string);

  assert.equal(harness.store.edgeAuditInserts.length, 0);
  assert.equal(harness.store.audit.length, 8);
  for (const row of harness.store.audit) {
    assert.equal(row.actor_user_id, ADMIN_ID);
    assert.equal('actor_email' in ((row ?? {}) as unknown as Record<string, unknown>), false);
    assert.equal(row.details.outcome, 'accepted');
    assert.ok(row.action.length >= 3 && row.action.length <= 80);
    assert.ok(row.target_type.length >= 3 && row.target_type.length <= 80);
  }

  const createRow = harness.store.audit.find((row) => row.action === 'sources.create');
  assert.equal(createRow?.target_type, 'kb_source');
  assert.equal(createRow?.target_id, source.id);
  assert.deepEqual(createRow?.details, { outcome: 'accepted', initial_status: 'draft' });

  const pathCreateRow = harness.store.audit.find((row) => row.action === 'paths.create');
  assert.deepEqual(pathCreateRow?.details, { outcome: 'accepted', initial_status: 'pending' });

  const updateRow = harness.store.audit.find((row) => row.action === 'paths.update');
  assert.equal(updateRow?.target_id, pathId);
  assert.equal(updateRow?.details.path_changed, false);
  assert.equal(updateRow?.details.collection_verification_reset, true);

  const verifyRow = harness.store.audit.find((row) => row.action === 'paths.verify_evidence');
  assert.equal(verifyRow?.target_type, 'kb_source_path');
  assert.equal(verifyRow?.details.check, 'public_access');
  assert.equal(verifyRow?.details.decision, 'verified');
  const pathStatusRow = harness.store.audit.find(
    (row) => row.action === 'paths.set_status' && row.details.to_status === 'approved',
  );
  assert.equal(pathStatusRow?.details.from_status, 'pending');
  const sourceStatusRow = harness.store.audit.find(
    (row) => row.action === 'sources.set_status' && row.details.to_status === 'approved',
  );
  assert.equal(sourceStatusRow?.target_type, 'kb_source');
  assert.equal(sourceStatusRow?.target_id, source.id);

  const serialized = JSON.stringify(harness.store.audit);
  assert.equal(serialized.includes('BIS/LEGAL'), false);
  assert.equal(serialized.includes('https://www.bis.gov.in/product/overview'), false);
  assert.equal(serialized.includes('Internal note'), false);
  assert.equal(serialized.includes('admin-token'), false);
  assert.equal(serialized.includes('@'), false);
});

test('rejected approval attempts are audited by the Edge with reason codes only', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const path = await createPath(harness, source.id as string, '/product/overview');

  const missingChecks = await call(harness.handler, {
    body: {
      action: 'paths.set_status',
      payload: {
        path_id: path.id,
        expected_updated_at: pathUpdatedAt(harness, path.id as string),
        status: 'approved',
      },
    },
  });
  assert.equal(missingChecks.status, 422);
  const row = harness.store.audit.at(-1);
  assert.equal(row?.action, 'paths.set_status');
  assert.equal(row?.target_type, 'kb_source_path');
  assert.equal(row?.target_id, path.id);
  assert.equal(row?.details.outcome, 'rejected');
  assert.equal(row?.details.reason_code, 'APPROVAL_CHECKS_INCOMPLETE');
  assert.equal(row?.details.from_status, 'pending');
  assert.equal(row?.details.to_status, 'approved');
  assert.equal(JSON.stringify(row).includes('Permission letter'), false);
  assert.equal(harness.store.edgeAuditInserts.length, 1);

  const invalidPayload = await call(harness.handler, {
    body: { action: 'sources.set_status', payload: { source_id: source.id, status: 'rejected' } },
  });
  assert.equal(invalidPayload.status, 400);
  const invalidRow = harness.store.audit.at(-1);
  assert.equal(invalidRow?.action, 'sources.set_status');
  assert.equal(invalidRow?.details.outcome, 'rejected');
  assert.equal(invalidRow?.details.reason_code, 'INVALID_PAYLOAD');
});

test('rejected audit failure is logged and does not change the response or state', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const path = await createPath(harness, source.id as string, '/product/overview');
  const auditBefore = harness.store.audit.length;

  harness.store.failNextAuditInsert = true;
  const res = await call(harness.handler, {
    body: {
      action: 'paths.set_status',
      payload: {
        path_id: path.id,
        expected_updated_at: pathUpdatedAt(harness, path.id as string),
        status: 'approved',
      },
    },
  });
  assert.equal(res.status, 422);
  assert.equal((res.body.error as Record<string, unknown>).code, 'APPROVAL_CHECKS_INCOMPLETE');
  assert.equal(harness.store.audit.length, auditBefore);
  assert.equal(harness.logs.some((entry) => entry.event === 'kb_admin_rejected_audit_failed'), true);
  assert.equal(harness.store.paths.get(path.id as string)?.status, 'pending');
});

test('conflict on an audited action is audited as rejected and leaves the row unchanged', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const path = await createPath(harness, source.id as string, '/product/overview');
  const pathId = path.id as string;
  const prior = harness.store.paths.get(pathId);
  const auditBefore = harness.store.audit.length;

  const res = await call(harness.handler, {
    body: {
      action: 'paths.verify_evidence',
      payload: {
        path_id: pathId,
        expected_updated_at: '2026-12-20T08:00:00.000Z',
        check: 'collection',
        decision: 'verified',
      },
    },
  });
  assert.equal(res.status, 409);
  assert.equal((res.body.error as Record<string, unknown>).code, 'CONFLICT');
  assert.equal(harness.store.audit.length, auditBefore + 1);
  const row = harness.store.audit.at(-1);
  assert.equal(row?.details.outcome, 'rejected');
  assert.equal(row?.details.reason_code, 'CONCURRENT_MODIFICATION');
  assert.equal(row?.details.check, 'collection');
  assert.deepEqual(harness.store.paths.get(pathId), prior);
});
