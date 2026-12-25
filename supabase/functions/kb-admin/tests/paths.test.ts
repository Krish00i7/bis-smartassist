import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_ID,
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

async function setupApproved(harness: Harness): Promise<{ sourceId: string; pathId: string }> {
  const source = await createSource(harness);
  const sourceId = source.id as string;
  const path = await createPath(harness, sourceId, '/product/overview');
  const pathId = path.id as string;
  await recordEvidence(harness, pathId);
  await verifyAllChecks(harness, pathId);
  await approvePath(harness, pathId);
  await approveSource(harness, sourceId);
  return { sourceId, pathId };
}

function addDocument(harness: Harness, sourceId: string, pathId: string): void {
  const timestamp = '2026-12-20T09:00:00.000Z';
  harness.store.documents.push({
    id: crypto.randomUUID(),
    source_id: sourceId,
    path_id: pathId,
    path: '/product/overview',
    url: 'https://www.bis.gov.in/product/overview',
    title: 'Overview',
    content_type: 'text/html',
    status: 'fetched',
    last_http_status: 200,
    first_seen_run_id: null,
    last_run_id: null,
    first_seen_at: timestamp,
    last_fetched_at: timestamp,
    last_success_at: timestamp,
    created_at: timestamp,
    updated_at: timestamp,
  });
}

async function addApprovedPath(harness: Harness, sourceId: string, path: string): Promise<string> {
  const created = await createPath(harness, sourceId, path);
  const pathId = created.id as string;
  await recordEvidence(harness, pathId);
  await verifyAllChecks(harness, pathId);
  await approvePath(harness, pathId);
  return pathId;
}

async function verifyCheck(
  harness: Harness,
  pathId: string,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const res = await call(harness.handler, {
    body: {
      action: 'paths.verify_evidence',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        ...payload,
      },
    },
  });
  if (res.status !== 200) throw new Error('verify failed: ' + res.status + ' ' + res.text);
  return (res.body.data as { path: Record<string, unknown> }).path;
}

test('paths.create accepts only exact BIS host canonical paths and creates pending paths', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const sourceId = source.id as string;

  const badPaths = [
    'https://standards.bis.gov.in/product',
    'https://bis.gov.in/product',
    'http://www.bis.gov.in/product',
    'https://www.bis.gov.in/product?x=1',
    'https://www.bis.gov.in/product#part',
    'https://www.bis.gov.in/a/%2e%2e/b',
    'https://www.bis.gov.in/a%2fb',
    'https://www.bis.gov.in//a',
    'https://www.bis.gov.in/a//',
    'https://www.bis.gov.in/brochure.pdf',
  ];
  for (const path of badPaths) {
    const res = await call(harness.handler, {
      body: { action: 'paths.create', payload: { source_id: sourceId, path } },
    });
    assert.equal(res.status, 400, path);
  }

  const forbidden = await call(harness.handler, {
    body: {
      action: 'paths.create',
      payload: { source_id: sourceId, path: '/product/overview', verified_by: ADMIN_ID },
    },
  });
  assert.equal(forbidden.status, 400);
  assert.equal(issueList(forbidden.body).some((item) => item.code === 'FORBIDDEN_FIELD'), true);

  const created = await call(harness.handler, {
    body: {
      action: 'paths.create',
      payload: { source_id: sourceId, path: 'https://www.bis.gov.in/product/overview' },
    },
  });
  assert.equal(created.status, 200);
  const path = (created.body.data as { path: Record<string, unknown> }).path;
  assert.equal(path.path, '/product/overview');
  assert.equal(path.status, 'pending');
  assert.equal(path.public_access_status, 'not_checked');
  assert.equal(path.collection_permission_basis, 'not_established');
  assert.equal(path.created_by, ADMIN_ID);

  const trailing = await call(harness.handler, {
    body: {
      action: 'paths.create',
      payload: { source_id: sourceId, path: 'https://www.bis.gov.in/product/overview/' },
    },
  });
  assert.equal(trailing.status, 200);
  const trailingPath = (trailing.body.data as { path: Record<string, unknown> }).path;
  assert.equal(trailingPath.path, '/product/overview/');
  assert.equal(trailingPath.status, 'pending');

  const duplicate = await call(harness.handler, {
    body: { action: 'paths.create', payload: { source_id: sourceId, path: '/product/overview' } },
  });
  assert.equal(duplicate.status, 409);
  assert.equal((duplicate.body.error as Record<string, unknown>).code, 'PATH_ALREADY_EXISTS');

  const missingSource = await call(harness.handler, {
    body: { action: 'paths.create', payload: { source_id: crypto.randomUUID(), path: '/product/overview' } },
  });
  assert.equal(missingSource.status, 404);
});

test('paths.update records permission evidence and validates references and timestamps', async () => {
  const harness = makeHarness();
  const source = await createSource(harness, { review_note: 'Internal review note 12345' });
  const sourceId = source.id as string;
  const path = await createPath(harness, sourceId, '/product/overview');
  const pathId = path.id as string;

  const reviewNote = await call(harness.handler, {
    body: {
      action: 'paths.update',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        collection_permission_basis: 'written_permission',
        collection_permission_reference: 'Internal review note 12345',
        collection_permission_recorded_at: '2026-12-18',
      },
    },
  });
  assert.equal(reviewNote.status, 422);
  assert.equal((reviewNote.body.error as Record<string, unknown>).code, 'REFERENCE_IS_REVIEW_NOTE');

  const shortRef = await call(harness.handler, {
    body: {
      action: 'paths.update',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        collection_permission_basis: 'written_permission',
        collection_permission_reference: 'short',
        collection_permission_recorded_at: '2026-12-18',
      },
    },
  });
  assert.equal(shortRef.status, 422);
  assert.equal(issueList(shortRef.body).some((item) => item.code === 'TOO_SHORT'), true);

  const inconsistent = await call(harness.handler, {
    body: {
      action: 'paths.update',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        collection_permission_reference: 'A long reference value',
      },
    },
  });
  assert.equal(inconsistent.status, 422);
  assert.equal(issueList(inconsistent.body).some((item) => item.code === 'EVIDENCE_INCONSISTENT'), true);

  const badDate = await call(harness.handler, {
    body: {
      action: 'paths.update',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        collection_permission_recorded_at: 'yesterday',
      },
    },
  });
  assert.equal(badDate.status, 400);
  assert.equal(issueList(badDate.body).some((item) => item.code === 'INVALID_TIMESTAMP'), true);

  const publicUrlUpdate = await call(harness.handler, {
    body: {
      action: 'paths.update',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        public_access_evidence_url: 'https://www.bis.gov.in/product/overview',
      },
    },
  });
  assert.equal(publicUrlUpdate.status, 400);
  assert.equal(issueList(publicUrlUpdate.body).some((item) => item.code === 'UNKNOWN_FIELD'), true);

  const saved = await recordEvidence(harness, pathId);
  assert.equal(saved.collection_permission_basis, 'written_permission');
  assert.equal(saved.ai_processing_permission_basis, 'written_permission');
  assert.equal(saved.collection_evidence_verified_by, null);
});

test('path approval fails with named missing checks and succeeds after all checks are verified', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const sourceId = source.id as string;
  const path = await createPath(harness, sourceId, '/product/overview');
  const pathId = path.id as string;

  const none = await call(harness.handler, {
    body: {
      action: 'paths.set_status',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        status: 'approved',
      },
    },
  });
  assert.equal(none.status, 422);
  const noneError = none.body.error as Record<string, unknown>;
  assert.equal(noneError.code, 'APPROVAL_CHECKS_INCOMPLETE');
  assert.match(noneError.message as string, /public access/);
  assert.match(noneError.message as string, /collection permission/);
  assert.match(noneError.message as string, /AI processing permission/);
  assert.deepEqual((noneError.details as Record<string, unknown>).missing_checks, [
    'public access',
    'collection permission',
    'AI processing permission',
  ]);
  assert.equal(harness.store.audit.at(-1)?.details.outcome, 'rejected');

  await recordEvidence(harness, pathId);
  await verifyCheck(harness, pathId, {
    check: 'public_access',
    decision: 'verified',
    evidence_url: 'https://www.bis.gov.in/product/overview',
  });
  await verifyCheck(harness, pathId, { check: 'collection', decision: 'verified' });

  const partial = await call(harness.handler, {
    body: {
      action: 'paths.set_status',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        status: 'approved',
      },
    },
  });
  assert.equal(partial.status, 422);
  const partialError = partial.body.error as Record<string, unknown>;
  assert.match(partialError.message as string, /AI processing permission/);
  assert.doesNotMatch(partialError.message as string, /public access/);
  assert.deepEqual((partialError.details as Record<string, unknown>).missing_checks, [
    'AI processing permission',
  ]);

  await verifyCheck(harness, pathId, { check: 'ai_processing', decision: 'verified' });
  const approved = await approvePath(harness, pathId);
  assert.equal(approved.status, 'approved');
});

test('verify_evidence uses only the token actor and server time and rejects client verifier fields', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const path = await createPath(harness, source.id as string, '/product/overview');
  const pathId = path.id as string;
  await recordEvidence(harness, pathId);

  const forged = await call(harness.handler, {
    body: {
      action: 'paths.verify_evidence',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        check: 'collection',
        decision: 'verified',
        verified_by: '99999999-9999-4999-8999-999999999999',
        collection_evidence_verified_at: '2020-01-01T00:00:00.000Z',
      },
    },
  });
  assert.equal(forged.status, 400);
  assert.equal((forged.body.error as Record<string, unknown>).code, 'INVALID_PAYLOAD');
  assert.equal(issueList(forged.body).some((item) => item.code === 'FORBIDDEN_FIELD'), true);
  const rejected = harness.store.audit.at(-1);
  assert.equal(rejected?.details.outcome, 'rejected');
  assert.equal(rejected?.details.reason_code, 'INVALID_PAYLOAD');
  assert.equal(JSON.stringify(rejected).includes('99999999'), false);
  assert.equal(JSON.stringify(rejected).includes('2020-01-01'), false);
  assert.equal(JSON.stringify(rejected).includes('admin-token'), false);

  const before = harness.store.paths.get(pathId);
  assert.equal(before?.collection_evidence_verified_by, null);

  const accepted = await call(harness.handler, {
    body: {
      action: 'paths.verify_evidence',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        check: 'collection',
        decision: 'verified',
      },
    },
  });
  assert.equal(accepted.status, 200);
  const verified = (accepted.body.data as { path: Record<string, unknown> }).path;
  assert.equal(verified.collection_evidence_verified_by, ADMIN_ID);
  assert.equal(typeof verified.collection_evidence_verified_at, 'string');
  assert.equal(harness.store.audit.at(-1)?.details.outcome, 'accepted');
  assert.equal(harness.store.audit.at(-1)?.actor_user_id, ADMIN_ID);
});

test('verify_evidence rejects missing evidence for collection and AI checks with an audit row', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const path = await createPath(harness, source.id as string, '/product/overview');
  const pathId = path.id as string;

  const res = await call(harness.handler, {
    body: {
      action: 'paths.verify_evidence',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        check: 'ai_processing',
        decision: 'verified',
      },
    },
  });
  assert.equal(res.status, 422);
  assert.equal((res.body.error as Record<string, unknown>).code, 'EVIDENCE_NOT_RECORDED');
  const audit = harness.store.audit.at(-1);
  assert.equal(audit?.details.outcome, 'rejected');
  assert.equal(audit?.details.reason_code, 'BASIS_NOT_ESTABLISHED');
  assert.equal(harness.store.paths.get(pathId)?.ai_evidence_verified_by, null);
});

test('permission evidence changes clear the matching verification and demote approved path to pending atomically', async () => {
  const harness = makeHarness();
  const { sourceId, pathId } = await setupApproved(harness);
  await addApprovedPath(harness, sourceId, '/product/faq');
  assert.equal(harness.store.paths.get(pathId)?.status, 'approved');

  const changed = await call(harness.handler, {
    body: {
      action: 'paths.update',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        collection_permission_reference: 'Replacement permission letter BIS/LEGAL/2026/009 dated 2026-12-19',
      },
    },
  });
  assert.equal(changed.status, 200);
  const row = (changed.body.data as { path: Record<string, unknown> }).path;
  assert.equal(row.status, 'pending');
  assert.equal(row.collection_evidence_verified_by, null);
  assert.equal(row.collection_evidence_verified_at, null);
  assert.equal(row.public_access_verified_by, ADMIN_ID);
  assert.equal(row.collection_permission_reference, 'Replacement permission letter BIS/LEGAL/2026/009 dated 2026-12-19');

  const reVerify = await call(harness.handler, {
    body: {
      action: 'paths.verify_evidence',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        check: 'collection',
        decision: 'verified',
      },
    },
  });
  assert.equal(reVerify.status, 200);
  assert.equal((reVerify.body.data as { path: Record<string, unknown> }).path.status, 'pending');
  const reApproved = await approvePath(harness, pathId);
  assert.equal(reApproved.status, 'approved');

  const aiChanged = await call(harness.handler, {
    body: {
      action: 'paths.update',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        ai_processing_permission_basis: 'legal_advice',
      },
    },
  });
  assert.equal(aiChanged.status, 200);
  const aiRow = (aiChanged.body.data as { path: Record<string, unknown> }).path;
  assert.equal(aiRow.status, 'pending');
  assert.equal(aiRow.ai_evidence_verified_by, null);
  assert.equal(aiRow.ai_evidence_verified_at, null);
  assert.equal(aiRow.collection_evidence_verified_by, ADMIN_ID);
  assert.equal(harness.store.sources.get(sourceId)?.status, 'approved');

  const publicChanged = await call(harness.handler, {
    body: {
      action: 'paths.verify_evidence',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        check: 'public_access',
        decision: 'verified',
        evidence_url: 'https://www.bis.gov.in/product/new-overview',
      },
    },
  });
  assert.equal(publicChanged.status, 200);
  const publicRow = (publicChanged.body.data as { path: Record<string, unknown> }).path;
  assert.equal(publicRow.status, 'pending');
  assert.equal(publicRow.public_access_evidence_url, 'https://www.bis.gov.in/product/new-overview');
});

test('withdrawing verification demotes an approved path to pending', async () => {
  const harness = makeHarness();
  const { sourceId, pathId } = await setupApproved(harness);
  await addApprovedPath(harness, sourceId, '/product/faq');

  const unverify = await call(harness.handler, {
    body: {
      action: 'paths.verify_evidence',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        check: 'collection',
        decision: 'unverified',
      },
    },
  });
  assert.equal(unverify.status, 200);
  const row = (unverify.body.data as { path: Record<string, unknown> }).path;
  assert.equal(row.status, 'pending');
  assert.equal(row.collection_evidence_verified_by, null);
  assert.equal(row.collection_evidence_verified_at, null);
  assert.equal(row.collection_permission_basis, 'written_permission');

  const blocked = await call(harness.handler, {
    body: {
      action: 'paths.verify_evidence',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        check: 'public_access',
        decision: 'blocked',
        evidence_url: 'https://example.test/evidence-note',
      },
    },
  });
  assert.equal(blocked.status, 200);
  const blockedRow = (blocked.body.data as { path: Record<string, unknown> }).path;
  assert.equal(blockedRow.public_access_status, 'blocked');
  assert.equal(blockedRow.public_access_verified_by, null);
  assert.equal(blockedRow.status, 'pending');
  assert.equal(typeof blockedRow.public_access_checked_at, 'string');
});

test('changing a path resets checks and is blocked when documents exist', async () => {
  const harness = makeHarness();
  const { sourceId, pathId } = await setupApproved(harness);
  await addApprovedPath(harness, sourceId, '/product/faq');

  const changed = await call(harness.handler, {
    body: {
      action: 'paths.update',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        path: '/product/new-overview',
      },
    },
  });
  assert.equal(changed.status, 200);
  const row = (changed.body.data as { path: Record<string, unknown> }).path;
  assert.equal(row.path, '/product/new-overview');
  assert.equal(row.status, 'pending');
  assert.equal(row.public_access_status, 'not_checked');
  assert.equal(row.public_access_verified_by, null);
  assert.equal(row.public_access_evidence_url, '');
  assert.equal(row.collection_permission_basis, 'not_established');
  assert.equal(row.collection_permission_reference, '');
  assert.equal(row.ai_processing_permission_basis, 'not_established');

  addDocument(harness, sourceId, pathId);
  const blockedUpdate = await call(harness.handler, {
    body: {
      action: 'paths.update',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        path: '/product/another',
      },
    },
  });
  assert.equal(blockedUpdate.status, 409);
  assert.equal((blockedUpdate.body.error as Record<string, unknown>).code, 'PATH_HAS_DOCUMENTS');

  const blockedDelete = await call(harness.handler, {
    body: {
      action: 'paths.delete',
      payload: { path_id: pathId, expected_updated_at: pathUpdatedAt(harness, pathId) },
    },
  });
  assert.equal(blockedDelete.status, 409);
  assert.equal((blockedDelete.body.error as Record<string, unknown>).code, 'PATH_HAS_DOCUMENTS');
});

test('path reject, pending reopen and delete transitions work', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const path = await createPath(harness, source.id as string, '/product/overview');
  const pathId = path.id as string;

  const reject = await call(harness.handler, {
    body: {
      action: 'paths.set_status',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        status: 'rejected',
      },
    },
  });
  assert.equal(reject.status, 200);
  assert.equal((reject.body.data as { path: Record<string, unknown> }).path.status, 'rejected');

  const rejectAgain = await call(harness.handler, {
    body: {
      action: 'paths.set_status',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        status: 'rejected',
      },
    },
  });
  assert.equal(rejectAgain.status, 409);

  const reopen = await call(harness.handler, {
    body: {
      action: 'paths.set_status',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        status: 'pending',
      },
    },
  });
  assert.equal(reopen.status, 200);
  assert.equal((reopen.body.data as { path: Record<string, unknown> }).path.status, 'pending');

  const reopenAgain = await call(harness.handler, {
    body: {
      action: 'paths.set_status',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        status: 'pending',
      },
    },
  });
  assert.equal(reopenAgain.status, 409);

  const deleted = await call(harness.handler, {
    body: {
      action: 'paths.delete',
      payload: { path_id: pathId, expected_updated_at: pathUpdatedAt(harness, pathId) },
    },
  });
  assert.equal(deleted.status, 200);
  assert.equal(harness.store.paths.has(pathId), false);
});

test('approved source keeps at least one approved verified path', async () => {
  const harness = makeHarness();
  const { sourceId, pathId } = await setupApproved(harness);

  const rejectLast = await call(harness.handler, {
    body: {
      action: 'paths.set_status',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        status: 'rejected',
      },
    },
  });
  assert.equal(rejectLast.status, 409);
  assert.equal((rejectLast.body.error as Record<string, unknown>).code, 'LAST_APPROVED_PATH');

  const deleteLast = await call(harness.handler, {
    body: {
      action: 'paths.delete',
      payload: { path_id: pathId, expected_updated_at: pathUpdatedAt(harness, pathId) },
    },
  });
  assert.equal(deleteLast.status, 409);
  assert.equal((deleteLast.body.error as Record<string, unknown>).code, 'LAST_APPROVED_PATH');

  const updateLast = await call(harness.handler, {
    body: {
      action: 'paths.update',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        collection_permission_reference: 'Replacement permission letter BIS/LEGAL/2026/009 dated 2026-12-19',
      },
    },
  });
  assert.equal(updateLast.status, 409);
  assert.equal((updateLast.body.error as Record<string, unknown>).code, 'LAST_APPROVED_PATH');

  const unverifyLast = await call(harness.handler, {
    body: {
      action: 'paths.verify_evidence',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        check: 'collection',
        decision: 'unverified',
      },
    },
  });
  assert.equal(unverifyLast.status, 409);
  assert.equal((unverifyLast.body.error as Record<string, unknown>).code, 'LAST_APPROVED_PATH');
  assert.equal(harness.store.sources.get(sourceId)?.status, 'approved');
  assert.equal(harness.store.paths.get(pathId)?.status, 'approved');
  assert.equal(harness.store.paths.get(pathId)?.collection_evidence_verified_by, ADMIN_ID);
  assert.equal(sourceUpdatedAt(harness, sourceId), harness.store.sources.get(sourceId)?.updated_at);
});
