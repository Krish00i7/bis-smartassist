import test from 'node:test';
import assert from 'node:assert/strict';
import { call, createPath, createSource, issueList, makeHarness } from './helpers.ts';
import type { Harness } from './helpers.ts';
import type { KbIngestionRunRow } from '../types.ts';

function makeRun(id: string, sourceId: string, overrides: Partial<KbIngestionRunRow> = {}): KbIngestionRunRow {
  const timestamp = '2026-12-20T09:00:00.000Z';
  return {
    id,
    source_id: sourceId,
    trigger_type: 'manual',
    status: 'failed',
    requested_by: null,
    max_pages: 3,
    request_delay_ms: 1000,
    pages_attempted: 2,
    pages_succeeded: 1,
    pages_failed: 1,
    pages_skipped: 0,
    documents_created: 1,
    documents_updated: 0,
    documents_unchanged: 0,
    chunks_created: 4,
    errors: [],
    error_message: null,
    started_at: timestamp,
    finished_at: timestamp,
    created_at: timestamp,
    updated_at: timestamp,
    ...overrides,
  };
}

async function seedListing(harness: Harness): Promise<{
  sourceId: string;
  runId: string;
  runNoErrorId: string;
  docId: string;
  failedDocId: string;
}> {
  const source = await createSource(harness, { name: 'Listing source' });
  const sourceId = source.id as string;
  const path = await createPath(harness, sourceId, '/product/overview');
  const pathId = path.id as string;
  const runId = crypto.randomUUID();
  const runNoErrorId = crypto.randomUUID();
  const docId = crypto.randomUUID();
  const failedDocId = crypto.randomUUID();
  const t1 = '2026-12-20T09:01:00.000Z';
  const t2 = '2026-12-20T09:02:00.000Z';

  harness.store.runs.push(
    makeRun(runId, sourceId, {
      created_at: t1,
      updated_at: t1,
      errors: [
        { url: 'https://www.bis.gov.in/product/overview', stage: 'fetch', code: 'HTTP_500', message: 'Server error', at: t1, secret: 'must-not-leak' },
        { url: 'https://www.bis.gov.in/product/faq', stage: 'validate', code: 'BLOCKED', message: 'Bad redirect', at: t2 },
      ],
    }),
    makeRun(runNoErrorId, sourceId, {
      status: 'succeeded',
      pages_failed: 0,
      errors: [],
      created_at: t2,
      updated_at: t2,
    }),
  );

  const docBase = {
    source_id: sourceId,
    path_id: pathId,
    path: '/product/overview',
    url: 'https://www.bis.gov.in/product/overview',
    title: 'Overview',
    content_type: 'text/html',
    last_http_status: 200,
    first_seen_run_id: runId,
    last_run_id: runId,
    first_seen_at: t1,
    last_fetched_at: t1,
    last_success_at: t1,
    updated_at: t1,
  };
  harness.store.documents.push(
    { ...docBase, id: docId, status: 'fetched', created_at: t1 },
    {
      ...docBase,
      id: failedDocId,
      status: 'failed',
      path: '/product/faq',
      url: 'https://www.bis.gov.in/product/faq',
      last_http_status: 500,
      created_at: t2,
      updated_at: t2,
    },
  );

  const v1 = crypto.randomUUID();
  const v2 = crypto.randomUUID();
  harness.store.versions.push(
    {
      id: v1,
      document_id: docId,
      run_id: runId,
      version_number: 1,
      content_sha256: 'a'.repeat(64),
      title: 'Overview v1',
      language: 'en',
      word_count: 100,
      char_count: 500,
      http_status: 200,
      fetched_at: t1,
      created_at: t1,
      content_text: 'RAW VERSION ONE TEXT',
    },
    {
      id: v2,
      document_id: docId,
      run_id: runId,
      version_number: 2,
      content_sha256: 'b'.repeat(64),
      title: 'Overview v2',
      language: 'en',
      word_count: 120,
      char_count: 600,
      http_status: 200,
      fetched_at: t2,
      created_at: t2,
      content_text: 'RAW VERSION TWO TEXT',
    },
  );
  harness.store.chunkCounts.set(v1, 1);
  harness.store.chunkCounts.set(v2, 3);
  return { sourceId, runId, runNoErrorId, docId, failedDocId };
}

test('runs.list returns metadata, source name and error counts without raw error arrays', async () => {
  const harness = makeHarness();
  const { sourceId, runId, runNoErrorId } = await seedListing(harness);

  const res = await call(harness.handler, {
    body: { action: 'runs.list', payload: { source_id: sourceId, limit: 10 } },
  });
  assert.equal(res.status, 200);
  const runs = (res.body.data as { runs: Array<Record<string, unknown>> }).runs;
  assert.equal(runs.length, 2);
  assert.equal(runs[0].id, runNoErrorId);
  assert.equal(runs[0].error_count, 0);
  assert.equal('errors' in runs[0], false);
  assert.equal(runs[1].id, runId);
  assert.equal(runs[1].error_count, 2);
  assert.equal(runs[1].source_name, 'Listing source');
  assert.equal(res.text.includes('must-not-leak'), false);

  const paged = await call(harness.handler, {
    body: { action: 'runs.list', payload: { source_id: sourceId, limit: 1, offset: 1 } },
  });
  assert.equal((paged.body.data as { runs: unknown[] }).runs.length, 1);
  assert.equal((paged.body.data as { runs: Array<Record<string, unknown>> }).runs[0].id, runId);
});

test('runs.get returns sanitized error entries and 404 for missing run', async () => {
  const harness = makeHarness();
  const { runId } = await seedListing(harness);

  const res = await call(harness.handler, {
    body: { action: 'runs.get', payload: { run_id: runId } },
  });
  assert.equal(res.status, 200);
  const run = (res.body.data as { run: Record<string, unknown> }).run;
  const errors = run.errors as Array<Record<string, unknown>>;
  assert.equal(errors.length, 2);
  assert.equal(errors[0].code, 'HTTP_500');
  assert.equal('secret' in errors[0], false);
  assert.equal(run.error_count, 2);
  assert.equal(run.source_name, 'Listing source');
  assert.equal(res.text.includes('must-not-leak'), false);

  const missing = await call(harness.handler, {
    body: { action: 'runs.get', payload: { run_id: crypto.randomUUID() } },
  });
  assert.equal(missing.status, 404);
  assert.equal((missing.body.error as Record<string, unknown>).code, 'RUN_NOT_FOUND');
});

test('documents.list returns source name, latest version and chunk count with filters', async () => {
  const harness = makeHarness();
  const { sourceId, docId, failedDocId } = await seedListing(harness);

  const res = await call(harness.handler, {
    body: { action: 'documents.list', payload: { source_id: sourceId } },
  });
  assert.equal(res.status, 200);
  const documents = (res.body.data as { documents: Array<Record<string, unknown>> }).documents;
  assert.equal(documents.length, 2);
  assert.equal(documents[0].id, failedDocId);
  const first = documents.find((doc) => doc.id === docId);
  if (!first) throw new Error('expected document was missing');
  assert.equal(first.source_name, 'Listing source');
  const latest = first.latest_version as Record<string, unknown>;
  assert.equal(latest.version_number, 2);
  assert.equal(latest.chunk_count, 3);
  assert.equal(latest.content_sha256, 'b'.repeat(64));
  assert.equal('content_text' in first, false);

  const filtered = await call(harness.handler, {
    body: { action: 'documents.list', payload: { status: 'failed', limit: 10 } },
  });
  const failedDocs = (filtered.body.data as { documents: Array<Record<string, unknown>> }).documents;
  assert.equal(failedDocs.length, 1);
  assert.equal(failedDocs[0].id, failedDocId);
});

test('documents.list_versions returns version metadata only, newest first', async () => {
  const harness = makeHarness();
  const { docId } = await seedListing(harness);

  const res = await call(harness.handler, {
    body: { action: 'documents.list_versions', payload: { document_id: docId } },
  });
  assert.equal(res.status, 200);
  const data = res.body.data as { document: Record<string, unknown>; versions: Array<Record<string, unknown>> };
  assert.equal(data.document.id, docId);
  assert.equal(data.versions.length, 2);
  assert.equal(data.versions[0].version_number, 2);
  assert.equal(data.versions[1].version_number, 1);
  assert.equal('content_text' in data.versions[0], false);
  assert.equal(res.text.includes('RAW VERSION'), false);

  const missing = await call(harness.handler, {
    body: { action: 'documents.list_versions', payload: { document_id: crypto.randomUUID() } },
  });
  assert.equal(missing.status, 404);
  assert.equal((missing.body.error as Record<string, unknown>).code, 'DOCUMENT_NOT_FOUND');
});

test('errors.list returns safe run errors and failed documents with filters', async () => {
  const harness = makeHarness();
  const { sourceId, runId, failedDocId } = await seedListing(harness);

  const res = await call(harness.handler, {
    body: { action: 'errors.list', payload: { source_id: sourceId } },
  });
  assert.equal(res.status, 200);
  const data = res.body.data as {
    run_errors: Array<Record<string, unknown>>;
    failed_documents: Array<Record<string, unknown>>;
  };
  assert.equal(data.run_errors.length, 2);
  assert.equal(data.run_errors[0].run_id, runId);
  assert.equal('secret' in (data.run_errors[0].error as Record<string, unknown>), false);
  assert.equal(data.failed_documents.length, 1);
  assert.equal(data.failed_documents[0].id, failedDocId);
  assert.equal(data.failed_documents[0].source_name, 'Listing source');
  assert.equal(res.text.includes('must-not-leak'), false);

  const limited = await call(harness.handler, {
    body: { action: 'errors.list', payload: { run_id: runId, limit: 1 } },
  });
  const limitedData = limited.body.data as {
    run_errors: unknown[];
    failed_documents: Array<Record<string, unknown>>;
  };
  assert.equal(limitedData.run_errors.length, 1);
  assert.equal(limitedData.failed_documents.length, 1);
  assert.equal(limitedData.failed_documents[0].source_id, sourceId);
});

test('listing payload schemas reject invalid paging, filters and unknown fields', async () => {
  const harness = makeHarness();
  const cases: Array<Record<string, unknown>> = [
    { action: 'runs.list', payload: { limit: 0 } },
    { action: 'runs.list', payload: { limit: 101 } },
    { action: 'runs.list', payload: { offset: '1' } },
    { action: 'runs.list', payload: { unknown: true } },
    { action: 'documents.list', payload: { status: 'bogus' } },
    { action: 'documents.list', payload: { source_id: 'not-a-uuid' } },
    { action: 'errors.list', payload: { run_id: 'not-a-uuid' } },
    { action: 'documents.list_versions', payload: { document_id: 'not-a-uuid' } },
    { action: 'runs.get', payload: {} },
  ];
  for (const body of cases) {
    const res = await call(harness.handler, { body });
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal((res.body.error as Record<string, unknown>).code, 'INVALID_PAYLOAD', JSON.stringify(body));
    assert.ok(issueList(res.body).length > 0, JSON.stringify(body));
  }
});
