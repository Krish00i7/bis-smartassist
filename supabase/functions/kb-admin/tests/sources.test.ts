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

test('sources.create validates input and always creates a draft with include_pdf false', async () => {
  const harness = makeHarness();

  const shortName = await call(harness.handler, {
    body: { action: 'sources.create', payload: { name: 'A' } },
  });
  assert.equal(shortName.status, 400);
  assert.equal(issueList(shortName.body).some((item) => item.code === 'TOO_SHORT'), true);

  const pdf = await call(harness.handler, {
    body: { action: 'sources.create', payload: { name: 'BIS Source', include_pdf: true } },
  });
  assert.equal(pdf.status, 400);
  assert.equal(issueList(pdf.body).some((item) => item.code === 'PDF_NOT_ALLOWED'), true);

  const status = await call(harness.handler, {
    body: { action: 'sources.create', payload: { name: 'BIS Source', status: 'approved' } },
  });
  assert.equal(status.status, 400);
  assert.equal(issueList(status.body).some((item) => item.code === 'FORBIDDEN_FIELD'), true);

  const httpTerms = await call(harness.handler, {
    body: { action: 'sources.create', payload: { name: 'BIS Source', terms_url: 'http://bis.gov.in/terms' } },
  });
  assert.equal(httpTerms.status, 400);
  assert.equal(issueList(httpTerms.body).some((item) => item.code === 'INVALID_HTTPS_URL'), true);

  const extra = await call(harness.handler, {
    body: { action: 'sources.create', payload: { name: 'BIS Source', unsupported: true } },
  });
  assert.equal(extra.status, 400);
  assert.equal(issueList(extra.body).some((item) => item.code === 'UNKNOWN_FIELD'), true);

  assert.equal(harness.store.sources.size, 0);
  assert.equal(harness.store.rpcCalls.length, 0);

  const source = await createSource(harness, { name: '  BIS Overview  ' });
  assert.equal(source.status, 'draft');
  assert.equal(source.include_pdf, false);
  assert.equal(source.name, 'BIS Overview');
  assert.equal(source.created_by, ADMIN_ID);
  assert.equal(source.updated_by, ADMIN_ID);
});

test('sources.list returns path counts per source', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const sourceId = source.id as string;
  const path = await createPath(harness, sourceId, '/product/overview');
  await createPath(harness, sourceId, '/product/faq');
  const pathId = path.id as string;
  await recordEvidence(harness, pathId);
  await verifyAllChecks(harness, pathId);
  await approvePath(harness, pathId);

  const res = await call(harness.handler, {
    body: { action: 'sources.list', payload: {} },
  });
  assert.equal(res.status, 200);
  const sources = (res.body.data as { sources: Array<Record<string, unknown>> }).sources;
  assert.equal(sources.length, 1);
  assert.deepEqual(sources[0].path_counts, { total: 2, pending: 1, approved: 1, rejected: 0 });
});

test('sources.update validates fields and protects approved source attribution rules', async () => {
  const harness = makeHarness();
  const source = await createSource(harness, { review_note: 'Internal note only 12345' });
  const sourceId = source.id as string;

  const rename = await call(harness.handler, {
    body: {
      action: 'sources.update',
      payload: {
        source_id: sourceId,
        expected_updated_at: sourceUpdatedAt(harness, sourceId),
        name: 'Renamed source',
      },
    },
  });
  assert.equal(rename.status, 200);
  const renamed = (rename.body.data as { source: Record<string, unknown> }).source;
  assert.equal(renamed.name, 'Renamed source');
  assert.equal(renamed.updated_by, ADMIN_ID);

  const forbiddenStatus = await call(harness.handler, {
    body: {
      action: 'sources.update',
      payload: {
        source_id: sourceId,
        expected_updated_at: sourceUpdatedAt(harness, sourceId),
        status: 'approved',
      },
    },
  });
  assert.equal(forbiddenStatus.status, 400);
  assert.equal(issueList(forbiddenStatus.body).some((item) => item.code === 'FORBIDDEN_FIELD'), true);

  const pdf = await call(harness.handler, {
    body: {
      action: 'sources.update',
      payload: {
        source_id: sourceId,
        expected_updated_at: sourceUpdatedAt(harness, sourceId),
        include_pdf: true,
      },
    },
  });
  assert.equal(pdf.status, 400);

  const noFields = await call(harness.handler, {
    body: {
      action: 'sources.update',
      payload: { source_id: sourceId, expected_updated_at: sourceUpdatedAt(harness, sourceId) },
    },
  });
  assert.equal(noFields.status, 400);
  assert.equal(issueList(noFields.body).some((item) => item.code === 'NO_UPDATE_FIELDS'), true);

  const path = await createPath(harness, sourceId, '/product/overview');
  await recordEvidence(harness, path.id as string);
  await verifyAllChecks(harness, path.id as string);
  await approvePath(harness, path.id as string);
  await approveSource(harness, sourceId);

  const invalidAttribution = await call(harness.handler, {
    body: {
      action: 'sources.update',
      payload: {
        source_id: sourceId,
        expected_updated_at: sourceUpdatedAt(harness, sourceId),
        attribution_name: '',
      },
    },
  });
  assert.equal(invalidAttribution.status, 422);
  assert.equal(
    (invalidAttribution.body.error as Record<string, unknown>).code,
    'SOURCE_ATTRIBUTION_INCOMPLETE',
  );

  const stillThere = harness.store.sources.get(sourceId);
  assert.equal(stillThere?.status, 'approved');
});

test('source approval needs an approved verified path; path approval works while source is draft', async () => {
  const harness = makeHarness();
  const source = await createSource(harness);
  const sourceId = source.id as string;

  const noPath = await call(harness.handler, {
    body: {
      action: 'sources.set_status',
      payload: {
        source_id: sourceId,
        expected_updated_at: sourceUpdatedAt(harness, sourceId),
        status: 'approved',
      },
    },
  });
  assert.equal(noPath.status, 422);
  assert.equal((noPath.body.error as Record<string, unknown>).code, 'NO_APPROVED_PATH');
  const rejectedAudit = harness.store.audit.at(-1);
  assert.equal(rejectedAudit?.action, 'sources.set_status');
  assert.equal(rejectedAudit?.target_type, 'kb_source');
  assert.equal(rejectedAudit?.target_id, sourceId);
  assert.equal(rejectedAudit?.details.outcome, 'rejected');
  assert.equal(rejectedAudit?.details.reason_code, 'NO_APPROVED_PATH');
  assert.equal('actor_email' in ((rejectedAudit ?? {}) as Record<string, unknown>), false);

  const path = await createPath(harness, sourceId, '/product/overview');
  await recordEvidence(harness, path.id as string);
  await verifyAllChecks(harness, path.id as string);
  const approvedPath = await approvePath(harness, path.id as string);
  assert.equal(approvedPath.status, 'approved');
  assert.equal(harness.store.sources.get(sourceId)?.status, 'draft');

  const approvedSource = await approveSource(harness, sourceId);
  assert.equal(approvedSource.status, 'approved');

  const pause = await call(harness.handler, {
    body: {
      action: 'sources.set_status',
      payload: {
        source_id: sourceId,
        expected_updated_at: sourceUpdatedAt(harness, sourceId),
        status: 'paused',
      },
    },
  });
  assert.equal(pause.status, 200);
  assert.equal((pause.body.data as { source: Record<string, unknown> }).source.status, 'paused');

  const resume = await call(harness.handler, {
    body: {
      action: 'sources.set_status',
      payload: {
        source_id: sourceId,
        expected_updated_at: sourceUpdatedAt(harness, sourceId),
        status: 'approved',
      },
    },
  });
  assert.equal(resume.status, 200);
  assert.equal((resume.body.data as { source: Record<string, unknown> }).source.status, 'approved');
});

test('source status transitions reject invalid moves and paused source cannot resume without approved path', async () => {
  const harness = makeHarness();
  const draft = await createSource(harness, { name: 'Draft source' });
  const draftId = draft.id as string;

  const pauseDraft = await call(harness.handler, {
    body: {
      action: 'sources.set_status',
      payload: {
        source_id: draftId,
        expected_updated_at: sourceUpdatedAt(harness, draftId),
        status: 'paused',
      },
    },
  });
  assert.equal(pauseDraft.status, 409);
  assert.equal((pauseDraft.body.error as Record<string, unknown>).code, 'INVALID_SOURCE_TRANSITION');
  assert.equal(harness.store.audit.at(-1)?.details.outcome, 'rejected');

  const path = await createPath(harness, draftId, '/product/overview');
  const pathId = path.id as string;
  await recordEvidence(harness, pathId);
  await verifyAllChecks(harness, pathId);
  await approvePath(harness, pathId);
  await approveSource(harness, draftId);

  const approveAgain = await call(harness.handler, {
    body: {
      action: 'sources.set_status',
      payload: {
        source_id: draftId,
        expected_updated_at: sourceUpdatedAt(harness, draftId),
        status: 'approved',
      },
    },
  });
  assert.equal(approveAgain.status, 409);

  const pause = await call(harness.handler, {
    body: {
      action: 'sources.set_status',
      payload: {
        source_id: draftId,
        expected_updated_at: sourceUpdatedAt(harness, draftId),
        status: 'paused',
      },
    },
  });
  assert.equal(pause.status, 200);

  const rejectPath = await call(harness.handler, {
    body: {
      action: 'paths.set_status',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        status: 'rejected',
      },
    },
  });
  assert.equal(rejectPath.status, 200);

  const resume = await call(harness.handler, {
    body: {
      action: 'sources.set_status',
      payload: {
        source_id: draftId,
        expected_updated_at: sourceUpdatedAt(harness, draftId),
        status: 'approved',
      },
    },
  });
  assert.equal(resume.status, 422);
  assert.equal((resume.body.error as Record<string, unknown>).code, 'NO_APPROVED_PATH');
});

test('source delete is allowed without dependencies and blocked by runs or documents', async () => {
  const harness = makeHarness();
  const source = await createSource(harness, { name: 'Deletable source' });
  const sourceId = source.id as string;
  const path = await createPath(harness, sourceId, '/product/overview');
  const pathId = path.id as string;

  const deleted = await call(harness.handler, {
    body: {
      action: 'sources.delete',
      payload: { source_id: sourceId, expected_updated_at: sourceUpdatedAt(harness, sourceId) },
    },
  });
  assert.equal(deleted.status, 200);
  assert.equal((deleted.body.data as Record<string, unknown>).deleted, true);
  assert.equal(harness.store.sources.has(sourceId), false);
  assert.equal(harness.store.paths.has(pathId), false);

  const withDocs = await createSource(harness, { name: 'Source with docs' });
  const withDocsId = withDocs.id as string;
  const docsPath = await createPath(harness, withDocsId, '/product/overview');
  const timestamp = '2026-12-20T09:00:00.000Z';
  harness.store.documents.push({
    id: crypto.randomUUID(),
    source_id: withDocsId,
    path_id: docsPath.id as string,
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
  const blocked = await call(harness.handler, {
    body: {
      action: 'sources.delete',
      payload: { source_id: withDocsId, expected_updated_at: sourceUpdatedAt(harness, withDocsId) },
    },
  });
  assert.equal(blocked.status, 409);
  assert.equal((blocked.body.error as Record<string, unknown>).code, 'SOURCE_IN_USE');

  const missing = await call(harness.handler, {
    body: {
      action: 'sources.delete',
      payload: { source_id: crypto.randomUUID(), expected_updated_at: '2026-12-20T09:00:00.000Z' },
    },
  });
  assert.equal(missing.status, 404);
});
