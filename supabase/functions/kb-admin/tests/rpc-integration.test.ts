import test from 'node:test';
import assert from 'node:assert/strict';
import { createKbAdminHandler, parseWriteEnabledFlag } from '../handler.ts';
import type { KbAdminDeps } from '../types.ts';
import {
  ADMIN_ID,
  ALLOWED_ORIGIN,
  approvePath,
  approveSource,
  call,
  createPath,
  createSource,
  issueList,
  makeHarness,
  pathUpdatedAt,
  recordEvidence,
  sourceUpdatedAt,
  verifyAllChecks,
} from './helpers.ts';
import type { Harness } from './helpers.ts';

const WRITE_ACTIONS: Array<{ action: string; payload: Record<string, unknown> }> = [
  { action: 'sources.create', payload: { name: 'Test source' } },
  { action: 'sources.update', payload: { source_id: '00000000-0000-4000-8000-000000000001', expected_updated_at: '2026-12-20T09:00:00.000Z', name: 'Test source' } },
  { action: 'sources.set_status', payload: { source_id: '00000000-0000-4000-8000-000000000001', expected_updated_at: '2026-12-20T09:00:00.000Z', status: 'approved' } },
  { action: 'sources.delete', payload: { source_id: '00000000-0000-4000-8000-000000000001', expected_updated_at: '2026-12-20T09:00:00.000Z' } },
  { action: 'paths.create', payload: { source_id: '00000000-0000-4000-8000-000000000001', path: '/product/overview' } },
  { action: 'paths.update', payload: { path_id: '00000000-0000-4000-8000-000000000002', expected_updated_at: '2026-12-20T09:00:00.000Z', path: '/product/overview' } },
  { action: 'paths.verify_evidence', payload: { path_id: '00000000-0000-4000-8000-000000000002', expected_updated_at: '2026-12-20T09:00:00.000Z', check: 'collection', decision: 'verified' } },
  { action: 'paths.set_status', payload: { path_id: '00000000-0000-4000-8000-000000000002', expected_updated_at: '2026-12-20T09:00:00.000Z', status: 'approved' } },
  { action: 'paths.delete', payload: { path_id: '00000000-0000-4000-8000-000000000002', expected_updated_at: '2026-12-20T09:00:00.000Z' } },
];

function lastRpc(harness: Harness): { name: string; args: Record<string, unknown> } {
  const entry = harness.store.rpcCalls.at(-1);
  if (!entry) throw new Error('expected an RPC call');
  return entry;
}

test('all nine write actions call their atomic RPC with the verified actor', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const sourceId = source.id as string;
  let entry = lastRpc(harness);
  assert.equal(entry.name, 'kb_admin_source_create_v1');
  assert.equal(entry.args.p_actor, ADMIN_ID);
  assert.equal(entry.args.p_name, 'BIS Product Overview');
  assert.equal(entry.args.p_review_note, '');

  const renamed = await call(harness.handler, {
    body: {
      action: 'sources.update',
      payload: {
        source_id: sourceId,
        expected_updated_at: sourceUpdatedAt(harness, sourceId),
        name: 'Renamed source',
      },
    },
  });
  assert.equal(renamed.status, 200);
  entry = lastRpc(harness);
  assert.equal(entry.name, 'kb_admin_source_update_v1');
  assert.equal(entry.args.p_actor, ADMIN_ID);
  assert.equal(entry.args.p_source_id, sourceId);
  assert.deepEqual(entry.args.p_patch, { name: 'Renamed source' });

  const path = await createPath(harness, sourceId, '/product/overview');
  const pathId = path.id as string;
  entry = lastRpc(harness);
  assert.equal(entry.name, 'kb_admin_path_create_v1');
  assert.equal(entry.args.p_actor, ADMIN_ID);
  assert.equal(entry.args.p_source_id, sourceId);
  assert.equal(entry.args.p_path, '/product/overview');

  const updated = await call(harness.handler, {
    body: {
      action: 'paths.update',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        collection_permission_basis: 'written_permission',
        collection_permission_reference: 'Permission letter BIS/LEGAL/2026/001 from BIS legal cell',
        collection_permission_recorded_at: '2026-12-18T00:00:00.000Z',
      },
    },
  });
  assert.equal(updated.status, 200);
  entry = lastRpc(harness);
  assert.equal(entry.name, 'kb_admin_path_update_v1');
  assert.equal(entry.args.p_actor, ADMIN_ID);
  assert.equal(entry.args.p_path_id, pathId);
  assert.deepEqual(entry.args.p_patch, {
    collection_permission_basis: 'written_permission',
    collection_permission_reference: 'Permission letter BIS/LEGAL/2026/001 from BIS legal cell',
    collection_permission_recorded_at: '2026-12-18T00:00:00.000Z',
  });

  const verify = await call(harness.handler, {
    body: {
      action: 'paths.verify_evidence',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        check: 'public_access',
        decision: 'verified',
        evidence_url: 'https://www.bis.gov.in/product/overview',
      },
    },
  });
  assert.equal(verify.status, 200);
  entry = lastRpc(harness);
  assert.equal(entry.name, 'kb_admin_path_verify_evidence_v1');
  assert.equal(entry.args.p_actor, ADMIN_ID);
  assert.equal(entry.args.p_check, 'public_access');
  assert.equal(entry.args.p_decision, 'verified');
  assert.equal(entry.args.p_evidence_url, 'https://www.bis.gov.in/product/overview');

  await recordEvidence(harness, pathId);
  await verifyAllChecks(harness, pathId);
  const approvedPath = await approvePath(harness, pathId);
  assert.equal(approvedPath.status, 'approved');
  entry = lastRpc(harness);
  assert.equal(entry.name, 'kb_admin_path_set_status_v1');
  assert.equal(entry.args.p_actor, ADMIN_ID);
  assert.equal(entry.args.p_to_status, 'approved');

  const approvedSource = await approveSource(harness, sourceId);
  assert.equal(approvedSource.status, 'approved');
  entry = lastRpc(harness);
  assert.equal(entry.name, 'kb_admin_source_set_status_v1');
  assert.equal(entry.args.p_actor, ADMIN_ID);
  assert.equal(entry.args.p_to_status, 'approved');

  const deletedPathRes = await call(harness.handler, {
    body: {
      action: 'paths.delete',
      payload: { path_id: pathId, expected_updated_at: pathUpdatedAt(harness, pathId) },
    },
  });
  assert.equal(deletedPathRes.status, 409);
  assert.equal((deletedPathRes.body.error as Record<string, unknown>).code, 'LAST_APPROVED_PATH');

  // A second path can be deleted while the source is paused.
  const paused = await call(harness.handler, {
    body: {
      action: 'sources.set_status',
      payload: {
        source_id: sourceId,
        expected_updated_at: sourceUpdatedAt(harness, sourceId),
        status: 'paused',
      },
    },
  });
  assert.equal(paused.status, 200);
  const extraPath = await createPath(harness, sourceId, '/product/faq');
  const extraPathId = extraPath.id as string;
  const deletedPath = await call(harness.handler, {
    body: {
      action: 'paths.delete',
      payload: { path_id: extraPathId, expected_updated_at: pathUpdatedAt(harness, extraPathId) },
    },
  });
  assert.equal(deletedPath.status, 200);
  entry = lastRpc(harness);
  assert.equal(entry.name, 'kb_admin_path_delete_v1');
  assert.equal(entry.args.p_actor, ADMIN_ID);
  assert.equal(entry.args.p_path_id, extraPathId);

  const deletedSource = await call(harness.handler, {
    body: {
      action: 'sources.delete',
      payload: { source_id: sourceId, expected_updated_at: sourceUpdatedAt(harness, sourceId) },
    },
  });
  assert.equal(deletedSource.status, 200);
  entry = lastRpc(harness);
  assert.equal(entry.name, 'kb_admin_source_delete_v1');
  assert.equal(entry.args.p_actor, ADMIN_ID);
  assert.equal(entry.args.p_source_id, sourceId);
});

test('expected_updated_at precision is preserved and passed to every applicable RPC', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const sourceId = source.id as string;
  const path = await createPath(harness, sourceId, '/product/overview');
  const pathId = path.id as string;
  const microSourceTs = '2026-12-20T09:00:00.123456+00:00';
  const microPathTs = '2026-12-20T09:00:00.654321+00:00';
  const sourceRow = harness.store.sources.get(sourceId);
  const pathRow = harness.store.paths.get(pathId);
  if (!sourceRow || !pathRow) throw new Error('fixture missing');
  sourceRow.updated_at = microSourceTs;
  pathRow.updated_at = microPathTs;

  const update = await call(harness.handler, {
    body: {
      action: 'sources.update',
      payload: {
        source_id: sourceId,
        expected_updated_at: microSourceTs,
        name: 'Precision source',
      },
    },
  });
  assert.equal(update.status, 200);
  assert.equal(lastRpc(harness).args.p_expected_updated_at, microSourceTs);

  const updatePath = await call(harness.handler, {
    body: {
      action: 'paths.update',
      payload: {
        path_id: pathId,
        expected_updated_at: microPathTs,
        collection_permission_basis: 'written_permission',
        collection_permission_reference: 'Permission letter BIS/LEGAL/2026/001 from BIS legal cell',
        collection_permission_recorded_at: '2026-12-18T00:00:00.000Z',
      },
    },
  });
  assert.equal(updatePath.status, 200);
  assert.equal(lastRpc(harness).args.p_expected_updated_at, microPathTs);

  const newPathTs = harness.store.paths.get(pathId)?.updated_at as string;
  assert.match(newPathTs, /\.\d{3,6}/);
  const verify = await call(harness.handler, {
    body: {
      action: 'paths.verify_evidence',
      payload: {
        path_id: pathId,
        expected_updated_at: newPathTs,
        check: 'collection',
        decision: 'verified',
      },
    },
  });
  assert.equal(verify.status, 200);
  assert.equal(lastRpc(harness).args.p_expected_updated_at, newPathTs);

  const newPathTs2 = harness.store.paths.get(pathId)?.updated_at as string;
  const status = await call(harness.handler, {
    body: {
      action: 'paths.set_status',
      payload: { path_id: pathId, expected_updated_at: newPathTs2, status: 'rejected' },
    },
  });
  assert.equal(status.status, 200);
  assert.equal(lastRpc(harness).args.p_expected_updated_at, newPathTs2);

  const newSourceTs = harness.store.sources.get(sourceId)?.updated_at as string;
  const sourceStatus = await call(harness.handler, {
    body: {
      action: 'sources.set_status',
      payload: { source_id: sourceId, expected_updated_at: newSourceTs, status: 'paused' },
    },
  });
  assert.equal(sourceStatus.status, 409);
  assert.equal(lastRpc(harness).args.p_expected_updated_at, newSourceTs);

  const deletePathTs = '2026-12-20T09:00:00.777888+00:00';
  const pathRowForDelete = harness.store.paths.get(pathId);
  if (!pathRowForDelete) throw new Error('path fixture missing');
  pathRowForDelete.updated_at = deletePathTs;
  const deletePath = await call(harness.handler, {
    body: {
      action: 'paths.delete',
      payload: { path_id: pathId, expected_updated_at: deletePathTs },
    },
  });
  assert.equal(deletePath.status, 200);
  assert.equal(lastRpc(harness).args.p_expected_updated_at, deletePathTs);
});

test('KB_ADMIN_WRITE_ENABLED defaults to false and blocks all nine write actions', async () => {
  assert.equal(parseWriteEnabledFlag(undefined), false);
  assert.equal(parseWriteEnabledFlag(''), false);
  assert.equal(parseWriteEnabledFlag('false'), false);
  assert.equal(parseWriteEnabledFlag('1'), false);
  assert.equal(parseWriteEnabledFlag('true'), true);
  assert.equal(parseWriteEnabledFlag(' TRUE '), true);

  const harness = makeHarness({ writesEnabled: false });
  const source = await createSourceReadOnly(harness);
  const sourceId = source?.id as string;

  for (const { action, payload } of WRITE_ACTIONS) {
    const adjusted = { ...payload };
    if (action === 'sources.update' || action === 'sources.set_status' || action === 'sources.delete') {
      adjusted.source_id = sourceId;
    }
    if (action === 'paths.create') adjusted.source_id = sourceId;
    const res = await call(harness.handler, { body: { action, payload: adjusted } });
    assert.equal(res.status, 403, action);
    assert.equal((res.body.error as Record<string, unknown>).code, 'WRITES_DISABLED', action);
  }
  assert.equal(harness.store.rpcCalls.length, 0);
  assert.equal(harness.store.audit.length, 0);
  assert.equal(harness.store.sources.size, 1);

  const list = await call(harness.handler, { body: { action: 'sources.list', payload: {} } });
  assert.equal(list.status, 200);
  const listed = (list.body.data as { sources: Array<Record<string, unknown>> }).sources;
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, sourceId);

  // The handler default is also read-only when the flag is omitted.
  const store = harness.store;
  const deps: KbAdminDeps = {
    store,
    allowedOrigins: [ALLOWED_ORIGIN],
    verifyAccessToken: async () => ({ userId: ADMIN_ID }),
    now: () => new Date('2026-12-20T09:30:00.000Z'),
    logError: () => {},
  };
  const defaultHandler = createKbAdminHandler(deps);
  for (const { action, payload } of WRITE_ACTIONS) {
    const res = await call(defaultHandler, { body: { action, payload } });
    assert.equal(res.status, 403, action);
    assert.equal((res.body.error as Record<string, unknown>).code, 'WRITES_DISABLED', action);
  }
});

async function createSourceReadOnly(harness: Harness): Promise<Record<string, unknown> | null> {
  // Seed a fixture directly so the read-only test has valid ids.
  const timestamp = '2026-12-20T09:00:00.000Z';
  const id = '00000000-0000-4000-8000-000000000001';
  harness.store.sources.set(id, {
    id,
    name: 'Seeded source',
    status: 'draft',
    attribution_name: '',
    attribution_text: '',
    terms_url: '',
    review_note: '',
    include_pdf: false,
    created_by: ADMIN_ID,
    updated_by: ADMIN_ID,
    created_at: timestamp,
    updated_at: timestamp,
  });
  return { id };
}

test('write actions require admin authorization and never accept actor fields from the client', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const sourceId = source.id as string;

  for (const token of ['user-token', 'noprofile-token']) {
    const res = await call(harness.handler, {
      token,
      body: {
        action: 'sources.update',
        payload: {
          source_id: sourceId,
          expected_updated_at: sourceUpdatedAt(harness, sourceId),
          name: 'Not allowed',
        },
      },
    });
    assert.equal(res.status, 403, token);
    assert.equal((res.body.error as Record<string, unknown>).code, 'FORBIDDEN', token);
  }
  const callsBefore = harness.store.rpcCalls.length;
  assert.equal(callsBefore, 1);

  const forgedActor = await call(harness.handler, {
    body: {
      action: 'paths.create',
      payload: {
        source_id: sourceId,
        path: '/product/overview',
        actor_user_id: '99999999-9999-4999-8999-999999999999',
        p_actor: '99999999-9999-4999-8999-999999999999',
      },
    },
  });
  assert.equal(forgedActor.status, 400);
  assert.equal(issueList(forgedActor.body).some((item) => item.code === 'FORBIDDEN_FIELD'), true);
  assert.equal(harness.store.rpcCalls.length, 1);
});

test('missing or malformed expected_updated_at is rejected before any RPC call', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const sourceId = source.id as string;
  const path = await createPath(harness, sourceId, '/product/overview');
  const pathId = path.id as string;
  const callsBefore = harness.store.rpcCalls.length;

  const cases: Array<{ action: string; payload: Record<string, unknown> }> = [
    { action: 'sources.update', payload: { source_id: sourceId, name: 'No timestamp' } },
    { action: 'sources.set_status', payload: { source_id: sourceId, status: 'paused' } },
    { action: 'sources.delete', payload: { source_id: sourceId } },
    { action: 'paths.update', payload: { path_id: pathId, path: '/product/new' } },
    { action: 'paths.verify_evidence', payload: { path_id: pathId, check: 'collection', decision: 'verified' } },
    { action: 'paths.set_status', payload: { path_id: pathId, status: 'rejected' } },
    { action: 'paths.delete', payload: { path_id: pathId } },
  ];
  for (const { action, payload } of cases) {
    const res = await call(harness.handler, { body: { action, payload } });
    assert.equal(res.status, 400, action);
    assert.equal(issueList(res.body).some((item) => item.field === 'expected_updated_at' && item.code === 'REQUIRED'), true, action);
  }

  const malformed = await call(harness.handler, {
    body: {
      action: 'sources.update',
      payload: { source_id: sourceId, expected_updated_at: 'yesterday', name: 'Bad timestamp' },
    },
  });
  assert.equal(malformed.status, 400);
  assert.equal(issueList(malformed.body).some((item) => item.code === 'INVALID_TIMESTAMP'), true);
  assert.equal(harness.store.rpcCalls.length, callsBefore);
});

test('stale expected_updated_at returns 409 conflict for every applicable RPC', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const sourceId = source.id as string;
  const path = await createPath(harness, sourceId, '/product/overview');
  const pathId = path.id as string;
  const stale = '2026-12-20T08:00:00.000Z';

  const sourceUpdate = await call(harness.handler, {
    body: { action: 'sources.update', payload: { source_id: sourceId, expected_updated_at: stale, name: 'Stale' } },
  });
  assert.equal(sourceUpdate.status, 409);
  assert.equal((sourceUpdate.body.error as Record<string, unknown>).code, 'CONFLICT');

  const sourceStatus = await call(harness.handler, {
    body: { action: 'sources.set_status', payload: { source_id: sourceId, expected_updated_at: stale, status: 'approved' } },
  });
  assert.equal(sourceStatus.status, 409);
  assert.equal((sourceStatus.body.error as Record<string, unknown>).code, 'CONFLICT');
  const sourceStatusAudit = harness.store.audit.at(-1);
  assert.equal(sourceStatusAudit?.details.outcome, 'rejected');
  assert.equal(sourceStatusAudit?.details.reason_code, 'CONCURRENT_MODIFICATION');

  const sourceDelete = await call(harness.handler, {
    body: { action: 'sources.delete', payload: { source_id: sourceId, expected_updated_at: stale } },
  });
  assert.equal(sourceDelete.status, 409);
  assert.equal((sourceDelete.body.error as Record<string, unknown>).code, 'CONFLICT');

  const pathUpdate = await call(harness.handler, {
    body: { action: 'paths.update', payload: { path_id: pathId, expected_updated_at: stale, path: '/product/new' } },
  });
  assert.equal(pathUpdate.status, 409);
  assert.equal((pathUpdate.body.error as Record<string, unknown>).code, 'CONFLICT');

  const pathVerify = await call(harness.handler, {
    body: { action: 'paths.verify_evidence', payload: { path_id: pathId, expected_updated_at: stale, check: 'collection', decision: 'verified' } },
  });
  assert.equal(pathVerify.status, 409);
  assert.equal((pathVerify.body.error as Record<string, unknown>).code, 'CONFLICT');

  const pathStatus = await call(harness.handler, {
    body: { action: 'paths.set_status', payload: { path_id: pathId, expected_updated_at: stale, status: 'rejected' } },
  });
  assert.equal(pathStatus.status, 409);
  assert.equal((pathStatus.body.error as Record<string, unknown>).code, 'CONFLICT');

  const pathDelete = await call(harness.handler, {
    body: { action: 'paths.delete', payload: { path_id: pathId, expected_updated_at: stale } },
  });
  assert.equal(pathDelete.status, 409);
  assert.equal((pathDelete.body.error as Record<string, unknown>).code, 'CONFLICT');

  assert.equal(harness.store.sources.get(sourceId)?.name, 'BIS Product Overview');
  assert.equal(harness.store.paths.get(pathId)?.path, '/product/overview');
});

test('unchanged outcome returns the row without an audit row, and not_found maps to 404', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const sourceId = source.id as string;
  const path = await createPath(harness, sourceId, '/product/overview');
  const pathId = path.id as string;
  const auditBefore = harness.store.audit.length;

  const sameSource = await call(harness.handler, {
    body: {
      action: 'sources.update',
      payload: {
        source_id: sourceId,
        expected_updated_at: sourceUpdatedAt(harness, sourceId),
        name: source.name,
      },
    },
  });
  assert.equal(sameSource.status, 200);
  assert.equal((sameSource.body.data as { source: Record<string, unknown> }).source.name, source.name);

  const samePath = await call(harness.handler, {
    body: {
      action: 'paths.update',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        path: '/product/overview',
      },
    },
  });
  assert.equal(samePath.status, 200);
  assert.equal((samePath.body.data as { path: Record<string, unknown> }).path.path, '/product/overview');
  assert.equal(harness.store.audit.length, auditBefore);

  const missingSource = await call(harness.handler, {
    body: {
      action: 'sources.update',
      payload: {
        source_id: crypto.randomUUID(),
        expected_updated_at: '2026-12-20T09:00:00.000Z',
        name: 'Missing',
      },
    },
  });
  assert.equal(missingSource.status, 404);
  assert.equal((missingSource.body.error as Record<string, unknown>).code, 'SOURCE_NOT_FOUND');

  const missingPath = await call(harness.handler, {
    body: {
      action: 'paths.update',
      payload: {
        path_id: crypto.randomUUID(),
        expected_updated_at: '2026-12-20T09:00:00.000Z',
        path: '/product/missing',
      },
    },
  });
  assert.equal(missingPath.status, 404);
  assert.equal((missingPath.body.error as Record<string, unknown>).code, 'PATH_NOT_FOUND');
});
