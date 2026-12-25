import test from 'node:test';
import assert from 'node:assert/strict';
import { safeFetchText } from '../safe-fetch.ts';
import { processRun } from '../worker.ts';
import {
  FakeIngestStore,
  GOOD_HTML,
  ROBOTS_ALLOW_ALL,
  htmlResponse,
  makeApprovedPath,
  makeFetchMock,
  makeRun,
  makeSource,
  makeTestDeps,
  type FetchCall,
} from './ingest-helpers.ts';

const ORIGIN = 'https://www.bis.gov.in';
const PUBLIC_DNS = async () => ['93.184.216.34'];

test('safe fetch blocks private DNS before fetch and rejects unsafe redirects', async () => {
  const blockedMock = makeFetchMock({});
  await assert.rejects(
    () =>
      safeFetchText({
        path: '/product/overview',
        purpose: 'page',
        allowedPaths: new Set(['/product/overview']),
        maxBytes: 1024 * 1024,
        timeoutMs: 1000,
        userAgent: 'BISSmartAssistBot/1.0',
        resolveHost: async () => ['127.0.0.1'],
        pinnedFetch: blockedMock.pinnedFetch,
      }),
    /private or reserved/,
  );
  assert.equal(blockedMock.calls.length, 0);

  const redirectMock = makeFetchMock({
    [ORIGIN + '/product/overview?lang=en']: () =>
      htmlResponse('', { status: 302, headers: { location: 'https://evil.example.test/product/overview' } }),
  });
  await assert.rejects(
    () =>
      safeFetchText({
        path: '/product/overview',
        purpose: 'page',
        allowedPaths: new Set(['/product/overview']),
        maxBytes: 1024 * 1024,
        timeoutMs: 1000,
        userAgent: 'BISSmartAssistBot/1.0',
        resolveHost: PUBLIC_DNS,
        pinnedFetch: redirectMock.pinnedFetch,
      }),
    /redirect target is not allowed/,
  );
  assert.equal(redirectMock.calls.length, 1);

  const relativeMock = makeFetchMock({
    [ORIGIN + '/product/overview?lang=en']: () =>
      htmlResponse('', { status: 301, headers: { location: '/product/new-overview' } }),
    [ORIGIN + '/product/new-overview?lang=en']: () => htmlResponse('<html><body><p>Allowed page</p></body></html>'),
  });
  const followed = await safeFetchText({
    path: '/product/overview',
    purpose: 'page',
    allowedPaths: new Set(['/product/overview', '/product/new-overview']),
    maxBytes: 1024 * 1024,
    timeoutMs: 1000,
    userAgent: 'BISSmartAssistBot/1.0',
    resolveHost: PUBLIC_DNS,
    pinnedFetch: relativeMock.pinnedFetch,
  });
  assert.equal(followed.finalPath, '/product/new-overview');
  assert.equal(relativeMock.calls.length, 2);
});

test('safe fetch follows BIS language redirects for robots and approved pages only', async () => {
  const { pinnedFetch, calls } = makeFetchMock({
    [ORIGIN + '/robots.txt']: () =>
      htmlResponse('', { status: 302, headers: { location: '/robots.txt?lang=hi' } }),
    [ORIGIN + '/robots.txt?lang=hi']: () =>
      new Response('User-agent: *\nAllow: /\n', { headers: { 'content-type': 'text/plain' } }),
    [ORIGIN + '/product/overview/?lang=en']: () =>
      htmlResponse('<html><body><p>Product overview</p></body></html>'),
    [ORIGIN + '/product/overview/?lang=hi']: () =>
      htmlResponse('<html><body><p>ग्राहक अवलोकन</p></body></html>'),
  });
  const robots = await safeFetchText({
    path: '/robots.txt',
    purpose: 'robots',
    allowedPaths: new Set(['/product/overview/']),
    maxBytes: 1024 * 1024,
    timeoutMs: 1000,
    userAgent: 'BISSmartAssistBot/1.0',
    resolveHost: PUBLIC_DNS,
    pinnedFetch,
  });
  assert.equal(robots.finalPath, '/robots.txt');
  assert.equal(robots.finalUrl, ORIGIN + '/robots.txt');
  assert.equal(robots.html.includes('User-agent: *'), true);

  const page = await safeFetchText({
    path: '/product/overview/',
    purpose: 'page',
    allowedPaths: new Set(['/product/overview/']),
    maxBytes: 1024 * 1024,
    timeoutMs: 1000,
    userAgent: 'BISSmartAssistBot/1.0',
    resolveHost: PUBLIC_DNS,
    pinnedFetch,
    isPathAllowedByRobots: (path) => path === '/product/overview/',
  });
  assert.equal(page.finalPath, '/product/overview/');
  assert.equal(page.finalUrl, ORIGIN + '/product/overview/');
  assert.deepEqual(
    calls.map((call) => call.url),
    [
      ORIGIN + '/robots.txt',
      ORIGIN + '/robots.txt?lang=hi',
      ORIGIN + '/product/overview/?lang=en',
    ],
  );

  for (const badLocation of [
    '/product/overview/?foo=bar',
    '/product/overview/?lang=hi&foo=bar',
    '/product/overview/?lang=HI',
    '/product/overview/?lang=hi',
  ]) {
    const bad = makeFetchMock({
      [ORIGIN + '/product/overview/?lang=en']: () =>
        htmlResponse('', { status: 302, headers: { location: badLocation } }),
    });
    await assert.rejects(
      () =>
        safeFetchText({
          path: '/product/overview/',
          purpose: 'page',
          allowedPaths: new Set(['/product/overview/']),
          maxBytes: 1024 * 1024,
          timeoutMs: 1000,
          userAgent: 'BISSmartAssistBot/1.0',
          resolveHost: PUBLIC_DNS,
          pinnedFetch: bad.pinnedFetch,
        }),
      /redirect target is not allowed/,
      badLocation,
    );
    assert.equal(bad.calls.length, 1);
  }
});

test('worker ingests trailing-slash pages after BIS language redirects', async () => {
  const store = new FakeIngestStore();
  const source = makeSource();
  store.sources.set(source.id, source);
  store.paths.push(makeApprovedPath(source.id, '/product/overview/'));
  const run = makeRun({ source_id: source.id });
  store.runs.set(run.id, run);
  const { pinnedFetch, calls } = makeFetchMock({
    [ORIGIN + '/robots.txt']: () =>
      htmlResponse('', { status: 302, headers: { location: '/robots.txt?lang=hi' } }),
    [ORIGIN + '/robots.txt?lang=hi']: () =>
      new Response('User-agent: *\nAllow: /\n', { headers: { 'content-type': 'text/plain' } }),
    [ORIGIN + '/product/overview/?lang=en']: () => htmlResponse(GOOD_HTML),
  });
  const testDeps = makeTestDeps(store, { pinnedFetch });
  await processRun(run.id, testDeps.deps);

  assert.deepEqual(
    calls.map((call) => call.url),
    [
      ORIGIN + '/robots.txt',
      ORIGIN + '/robots.txt?lang=hi',
      ORIGIN + '/product/overview/?lang=en',
    ],
  );
  const finalRun = store.runs.get(run.id);
  assert.equal(finalRun?.status, 'succeeded');
  const doc = store.documents.find((entry) => entry.path === '/product/overview/');
  assert.equal(doc?.status, 'fetched');
  assert.equal(doc?.url, ORIGIN + '/product/overview/');
});

test('safe fetch and worker apply robots rules to redirect destinations', async () => {
  const direct = makeFetchMock({
    [ORIGIN + '/product/overview?lang=en']: () =>
      htmlResponse('', { status: 302, headers: { location: '/product/zzz-private' } }),
  });
  await assert.rejects(
    () =>
      safeFetchText({
        path: '/product/overview',
        purpose: 'page',
        allowedPaths: new Set(['/product/overview', '/product/zzz-private']),
        maxBytes: 1024 * 1024,
        timeoutMs: 1000,
        userAgent: 'BISSmartAssistBot/1.0',
        resolveHost: PUBLIC_DNS,
        pinnedFetch: direct.pinnedFetch,
        isPathAllowedByRobots: (path) => path !== '/product/zzz-private',
      }),
    /robots\.txt disallows the redirect target/,
  );
  assert.equal(direct.calls.length, 1);

  const store = new FakeIngestStore();
  const source = makeSource();
  store.sources.set(source.id, source);
  store.paths.push(
    makeApprovedPath(source.id, '/product/overview'),
    makeApprovedPath(source.id, '/product/zzz-private'),
  );
  const run = makeRun({ source_id: source.id });
  store.runs.set(run.id, run);
  const { pinnedFetch, calls } = makeFetchMock({
    [ORIGIN + '/robots.txt']: () =>
      new Response('User-agent: *\nDisallow: /product/zzz-private\n', {
        headers: { 'content-type': 'text/plain' },
      }),
    [ORIGIN + '/product/overview?lang=en']: () =>
      htmlResponse('', { status: 302, headers: { location: '/product/zzz-private' } }),
  });
  const testDeps = makeTestDeps(store, { pinnedFetch });
  await processRun(run.id, testDeps.deps);

  assert.equal(calls.some((call) => call.url === ORIGIN + '/product/zzz-private'), false);
  assert.equal(calls.length, 2);
  const finalRun = store.runs.get(run.id);
  const errors = finalRun?.errors as Array<Record<string, unknown>>;
  assert.equal(
    errors.some((entry) => entry.code === 'ROBOTS_DISALLOWED' && entry.stage === 'robots'),
    true,
  );
  const redirectDoc = store.documents.find((doc) => doc.path === '/product/overview');
  assert.equal(redirectDoc?.status, 'blocked');
});

test('safe fetch enforces content type, attachment, PDF and size limits', async () => {
  const base = {
    path: '/product/overview',
    purpose: 'page' as const,
    allowedPaths: new Set(['/product/overview']),
    maxBytes: 50,
    timeoutMs: 1000,
    userAgent: 'BISSmartAssistBot/1.0',
    resolveHost: PUBLIC_DNS,
  };

  const pdfType = makeFetchMock({ [ORIGIN + '/product/overview?lang=en']: () => htmlResponse('%PDF-1.7 data') });
  await assert.rejects(() => safeFetchText({ ...base, pinnedFetch: pdfType.pinnedFetch }), /PDF content/);

  const jsonType = makeFetchMock({
    [ORIGIN + '/product/overview?lang=en']: () => htmlResponse('{"a":1}', { contentType: 'application/json' }),
  });
  await assert.rejects(() => safeFetchText({ ...base, pinnedFetch: jsonType.pinnedFetch }), /Only HTML/);

  const attachment = makeFetchMock({
    [ORIGIN + '/product/overview?lang=en']: () =>
      htmlResponse('<html>ok</html>', { headers: { 'content-disposition': 'attachment; filename="x.pdf"' } }),
  });
  await assert.rejects(() => safeFetchText({ ...base, pinnedFetch: attachment.pinnedFetch }), /attachments are not accepted/);

  const large = makeFetchMock({
    [ORIGIN + '/product/overview?lang=en']: () => htmlResponse('<html>' + 'x'.repeat(100) + '</html>'),
  });
  await assert.rejects(() => safeFetchText({ ...base, pinnedFetch: large.pinnedFetch }), /size limit/);

  const httpError = makeFetchMock({
    [ORIGIN + '/product/overview?lang=en']: () => htmlResponse('server error', { status: 500 }),
  });
  await assert.rejects(() => safeFetchText({ ...base, maxBytes: 1024, pinnedFetch: httpError.pinnedFetch }), /HTTP 500/);
});

test('worker ingests an approved path sequentially, stores cleaned content and chunks, then skips duplicates', async () => {
  const store = new FakeIngestStore();
  const source = makeSource();
  store.sources.set(source.id, source);
  const pathRow = makeApprovedPath(source.id, '/product/overview');
  store.paths.push(pathRow);
  const run = makeRun({ source_id: source.id });
  store.runs.set(run.id, run);

  const robotsUrl = ORIGIN + '/robots.txt';
  const pageUrl = ORIGIN + '/product/overview';
  const pageRequestUrl = pageUrl + '?lang=en';
  const { pinnedFetch, calls } = makeFetchMock({
    [robotsUrl]: () => new Response(ROBOTS_ALLOW_ALL, { headers: { 'content-type': 'text/plain' } }),
    [pageRequestUrl]: () => htmlResponse(GOOD_HTML),
  });
  const testDeps = makeTestDeps(store, { pinnedFetch });
  await processRun(run.id, testDeps.deps);

  assert.equal(calls[0].url, robotsUrl);
  assert.equal(calls[1].url, pageRequestUrl);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].hostname, 'www.bis.gov.in');
  assert.equal(calls[0].address, '93.184.216.34');
  assert.equal(calls[1].address, '93.184.216.34');
  assert.equal(calls[1].headers['User-Agent'].startsWith('BISSmartAssistBot/1.0'), true);
  assert.equal(testDeps.sleeps.every((ms) => ms >= 500), true);
  // One polite delay between the robots.txt request and the first page request.
  assert.equal(testDeps.sleeps.length, 1);
  assert.equal(testDeps.sleeps[0], 1000);

  const finalRun = store.runs.get(run.id);
  assert.equal(finalRun?.status, 'succeeded');
  assert.equal(finalRun?.pages_attempted, 1);
  assert.equal(finalRun?.pages_succeeded, 1);
  assert.equal(finalRun?.pages_failed, 0);
  assert.equal(finalRun?.documents_created, 1);
  assert.equal(finalRun?.documents_unchanged, 0);
  assert.equal((finalRun?.chunks_created ?? 0) >= 1, true);
  assert.equal(finalRun?.error_message, null);
  assert.equal(finalRun?.finished_at !== null, true);

  const doc = store.documents[0];
  assert.equal(doc.url, pageUrl);
  assert.equal(doc.path, '/product/overview');
  assert.equal(doc.path_id, pathRow.id);
  assert.equal(doc.status, 'fetched');
  assert.equal(doc.last_http_status, 200);
  assert.equal(doc.title, 'BIS Product Overview');
  assert.equal(doc.first_seen_run_id, run.id);
  assert.equal(doc.last_success_at !== null, true);

  assert.equal(store.versions.length, 1);
  const version = store.versions[0];
  assert.equal(version.version_number, 1);
  assert.equal(version.http_status, 200);
  assert.equal(version.content_text.includes('Bureau of Indian Standards & product certification overview text.'), true);
  assert.equal(version.content_text.includes('Site header link'), false);
  assert.equal(version.content_text.includes('tracking script text'), false);
  assert.equal(version.content_text.includes('Copyright footer links'), false);
  assert.equal(version.content_sha256.length, 64);
  assert.equal(version.char_count, version.content_text.length);
  assert.equal(store.chunks.length, finalRun?.chunks_created ?? 0);
  assert.equal(store.chunks[0].document_version_id, version.id);
  assert.equal(store.chunks[0].heading_path, 'BIS Product Overview');
  assert.equal(store.chunks[0].metadata.source_url, pageUrl);

  // Second run with the same cleaned text must not create a new version.
  const secondRun = makeRun({ source_id: source.id });
  store.runs.set(secondRun.id, secondRun);
  const secondMock = makeFetchMock({
    [robotsUrl]: () => new Response(ROBOTS_ALLOW_ALL, { headers: { 'content-type': 'text/plain' } }),
    [pageRequestUrl]: () => htmlResponse(GOOD_HTML),
  });
  const secondDeps = makeTestDeps(store, { pinnedFetch: secondMock.pinnedFetch });
  await processRun(secondRun.id, secondDeps.deps);

  const secondFinal = store.runs.get(secondRun.id);
  assert.equal(secondFinal?.status, 'succeeded');
  assert.equal(secondFinal?.documents_unchanged, 1);
  assert.equal(secondFinal?.documents_updated, 0);
  assert.equal(secondFinal?.chunks_created, 0);
  assert.equal(store.versions.length, 1);
  assert.equal(store.documents[0].status, 'unchanged');
});

test('worker fetches only approved paths with all three checks verified', async () => {
  const store = new FakeIngestStore();
  const source = makeSource();
  store.sources.set(source.id, source);
  const good = makeApprovedPath(source.id, '/product/overview');
  const draft = makeApprovedPath(source.id, '/product/draft');
  draft.status = 'pending';
  const unverified = makeApprovedPath(source.id, '/product/unverified');
  unverified.ai_evidence_verified_by = null;
  unverified.ai_evidence_verified_at = null;
  store.paths.push(good, draft, unverified);
  const run = makeRun({ source_id: source.id });
  store.runs.set(run.id, run);

  const { pinnedFetch, calls } = makeFetchMock({
    [ORIGIN + '/robots.txt']: () => new Response(ROBOTS_ALLOW_ALL, { headers: { 'content-type': 'text/plain' } }),
    [ORIGIN + '/product/overview?lang=en']: () => htmlResponse(GOOD_HTML),
  });
  const testDeps = makeTestDeps(store, { pinnedFetch });
  await processRun(run.id, testDeps.deps);

  assert.deepEqual(
    calls.map((call) => call.url),
    [ORIGIN + '/robots.txt', ORIGIN + '/product/overview?lang=en'],
  );
  const finalRun = store.runs.get(run.id);
  assert.equal(finalRun?.status, 'partial');
  assert.equal(finalRun?.pages_succeeded, 1);
  assert.equal(finalRun?.pages_skipped, 1);
  const errors = finalRun?.errors as Array<Record<string, unknown>>;
  assert.equal(errors.some((entry) => entry.code === 'PATH_CHECKS_INCOMPLETE'), true);
  assert.equal(store.documents.some((doc) => doc.path === '/product/draft'), false);
  assert.equal(store.documents.some((doc) => doc.path === '/product/unverified'), false);
});

test('worker fails closed when robots.txt cannot be read or the source is not approved', async () => {
  const store = new FakeIngestStore();
  const source = makeSource();
  store.sources.set(source.id, source);
  store.paths.push(makeApprovedPath(source.id, '/product/overview'));
  const run = makeRun({ source_id: source.id });
  store.runs.set(run.id, run);

  const failingRobots = makeFetchMock({
    [ORIGIN + '/robots.txt']: () => htmlResponse('error', { status: 503 }),
  });
  const depsForRobots = makeTestDeps(store, { pinnedFetch: failingRobots.pinnedFetch });
  await processRun(run.id, depsForRobots.deps);
  const afterRobots = store.runs.get(run.id);
  assert.equal(afterRobots?.status, 'failed');
  assert.equal(afterRobots?.pages_attempted, 0);
  assert.equal(failingRobots.calls.length, 1);
  const robotsErrors = afterRobots?.errors as Array<Record<string, unknown>>;
  assert.equal(robotsErrors.some((entry) => entry.code === 'HTTP_ERROR'), true);

  const store2 = new FakeIngestStore();
  const pausedSource = makeSource({ status: 'paused' });
  store2.sources.set(pausedSource.id, pausedSource);
  store2.paths.push(makeApprovedPath(pausedSource.id, '/product/overview'));
  const blockedRun = makeRun({ source_id: pausedSource.id });
  store2.runs.set(blockedRun.id, blockedRun);
  const unusedFetch = makeFetchMock({});
  const depsForPaused = makeTestDeps(store2, { pinnedFetch: unusedFetch.pinnedFetch });
  await processRun(blockedRun.id, depsForPaused.deps);
  assert.equal(store2.runs.get(blockedRun.id)?.status, 'failed');
  assert.equal(unusedFetch.calls.length, 0);
});

test('worker blocks robots-disallowed pages and does not fetch them', async () => {
  const store = new FakeIngestStore();
  const source = makeSource();
  store.sources.set(source.id, source);
  const pathRow = makeApprovedPath(source.id, '/private/page');
  store.paths.push(pathRow);
  const run = makeRun({ source_id: source.id });
  store.runs.set(run.id, run);

  const { pinnedFetch, calls } = makeFetchMock({
    [ORIGIN + '/robots.txt']: () =>
      new Response('User-agent: *\nDisallow: /private\n', { headers: { 'content-type': 'text/plain' } }),
  });
  const testDeps = makeTestDeps(store, { pinnedFetch });
  await processRun(run.id, testDeps.deps);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, ORIGIN + '/robots.txt');
  const finalRun = store.runs.get(run.id);
  assert.equal(finalRun?.status, 'failed');
  assert.equal(finalRun?.pages_skipped, 1);
  assert.equal(finalRun?.pages_attempted, 0);
  const doc = store.documents[0];
  assert.equal(doc.status, 'blocked');
  assert.equal(doc.url, ORIGIN + '/private/page');
  const errors = finalRun?.errors as Array<Record<string, unknown>>;
  assert.equal(errors.some((entry) => entry.code === 'ROBOTS_DISALLOWED'), true);
});

test('worker marks failed pages, blocked redirects and keeps errors safe on partial runs', async () => {
  const store = new FakeIngestStore();
  const source = makeSource();
  store.sources.set(source.id, source);
  const okPath = makeApprovedPath(source.id, '/product/a-ok');
  const badPath = makeApprovedPath(source.id, '/product/b-error');
  const redirectPath = makeApprovedPath(source.id, '/product/c-redirect');
  store.paths.push(okPath, badPath, redirectPath);
  const run = makeRun({ source_id: source.id });
  store.runs.set(run.id, run);

  const { pinnedFetch } = makeFetchMock({
    [ORIGIN + '/robots.txt']: () => new Response(ROBOTS_ALLOW_ALL, { headers: { 'content-type': 'text/plain' } }),
    [ORIGIN + '/product/a-ok?lang=en']: () => htmlResponse(GOOD_HTML),
    [ORIGIN + '/product/b-error?lang=en']: () => htmlResponse('missing', { status: 404 }),
    [ORIGIN + '/product/c-redirect?lang=en']: () =>
      htmlResponse('', { status: 302, headers: { location: 'https://www.bis.gov.in/product/not-approved' } }),
  });
  const testDeps = makeTestDeps(store, { pinnedFetch });
  await processRun(run.id, testDeps.deps);

  const finalRun = store.runs.get(run.id);
  assert.equal(finalRun?.status, 'partial');
  assert.equal(finalRun?.pages_attempted, 3);
  assert.equal(finalRun?.pages_succeeded, 1);
  assert.equal(finalRun?.pages_failed, 2);
  const errors = finalRun?.errors as Array<Record<string, unknown>>;
  assert.equal(errors.some((entry) => entry.code === 'HTTP_ERROR'), true);
  assert.equal(errors.some((entry) => entry.code === 'REDIRECT_NOT_ALLOWED'), true);
  // The rejected redirect target is not fetched and is not stored in the error list.
  assert.equal(JSON.stringify(errors).includes('not-approved'), false);

  const errDoc = store.documents.find((doc) => doc.path === '/product/b-error');
  assert.equal(errDoc?.status, 'failed');
  assert.equal(errDoc?.last_http_status, 404);
  const redirectDoc = store.documents.find((doc) => doc.path === '/product/c-redirect');
  assert.equal(redirectDoc?.status, 'blocked');
  assert.equal(errors.length <= 100, true);
});

test('worker caps the pilot work list at 15 approved pages', async () => {
  const store = new FakeIngestStore();
  const source = makeSource();
  store.sources.set(source.id, source);
  const routes: Record<string, () => Response> = {
    [ORIGIN + '/robots.txt']: () => new Response(ROBOTS_ALLOW_ALL, { headers: { 'content-type': 'text/plain' } }),
  };
  for (let index = 0; index < 16; index += 1) {
    const path = `/product/page-${String(index).padStart(2, '0')}`;
    store.paths.push(makeApprovedPath(source.id, path));
    routes[ORIGIN + path + '?lang=en'] = () => htmlResponse(`<html><head><title>Page ${index}</title></head><body><p>Text ${index}</p></body></html>`);
  }
  const run = makeRun({ source_id: source.id, max_pages: 200 });
  store.runs.set(run.id, run);

  const { pinnedFetch, calls } = makeFetchMock(routes);
  const testDeps = makeTestDeps(store, { pinnedFetch });
  await processRun(run.id, testDeps.deps);

  assert.equal(calls.length, 16); // robots.txt + 15 pages
  assert.equal(calls.some((call) => call.url.endsWith("/product/page-15")), false);
  const finalRun = store.runs.get(run.id);
  assert.equal(finalRun?.status, 'succeeded');
  assert.equal(finalRun?.pages_attempted, 15);
  assert.equal(finalRun?.documents_created, 15);
});

test('worker stops and marks the run partial when the time budget is reached', async () => {
  const store = new FakeIngestStore();
  const source = makeSource();
  store.sources.set(source.id, source);
  store.paths.push(makeApprovedPath(source.id, '/product/a'), makeApprovedPath(source.id, '/product/b'));
  const run = makeRun({ source_id: source.id });
  store.runs.set(run.id, run);

  const { pinnedFetch, calls } = makeFetchMock({
    [ORIGIN + '/robots.txt']: () => new Response(ROBOTS_ALLOW_ALL, { headers: { 'content-type': 'text/plain' } }),
    [ORIGIN + '/product/a?lang=en']: () => htmlResponse('<html><body><p>First page text.</p></body></html>'),
    [ORIGIN + '/product/b?lang=en']: () => htmlResponse('<html><body><p>Second page text.</p></body></html>'),
  });
  const testDeps = makeTestDeps(store, { pinnedFetch, timeBudgetMs: 1500 });
  await processRun(run.id, testDeps.deps);

  const finalRun = store.runs.get(run.id);
  assert.equal(finalRun?.pages_attempted, 1);
  assert.equal(finalRun?.pages_succeeded, 1);
  assert.equal(finalRun?.pages_skipped, 1);
  assert.equal(finalRun?.status, 'partial');
  assert.equal(calls.length, 2);
  const errors = finalRun?.errors as Array<Record<string, unknown>>;
  assert.equal(errors.some((entry) => entry.code === 'TIME_BUDGET_EXHAUSTED'), true);
});

test('refresh timeout keeps the last successful version and status, then clears on success', async () => {
  const store = new FakeIngestStore();
  const source = makeSource();
  store.sources.set(source.id, source);
  store.paths.push(makeApprovedPath(source.id, '/product/overview'));
  const robotsUrl = ORIGIN + '/robots.txt';
  const pageRequestUrl = ORIGIN + '/product/overview?lang=en';
  const robots = () => new Response(ROBOTS_ALLOW_ALL, { headers: { 'content-type': 'text/plain' } });

  const firstRun = makeRun({ source_id: source.id });
  store.runs.set(firstRun.id, firstRun);
  const firstMock = makeFetchMock({
    [robotsUrl]: robots,
    [pageRequestUrl]: () => htmlResponse(GOOD_HTML),
  });
  await processRun(firstRun.id, makeTestDeps(store, { pinnedFetch: firstMock.pinnedFetch }).deps);
  assert.equal(store.versions.length, 1);
  const chunksAfterSuccess = store.chunks.length;
  const saved = store.documents[0];
  const savedStatus = saved.status;
  const savedSuccessAt = saved.last_success_at;
  const savedHttp = saved.last_http_status;

  const timeoutError = new Error('timeout');
  timeoutError.name = 'TimeoutError';
  const secondRun = makeRun({ source_id: source.id });
  store.runs.set(secondRun.id, secondRun);
  const failMock = makeFetchMock({
    [robotsUrl]: robots,
    [pageRequestUrl]: (_call: FetchCall) => {
      throw timeoutError;
    },
  });
  await processRun(secondRun.id, makeTestDeps(store, { pinnedFetch: failMock.pinnedFetch }).deps);

  const afterFailure = store.documents[0];
  assert.equal(store.runs.get(secondRun.id)?.status, 'failed');
  assert.equal(afterFailure.status, savedStatus);
  assert.equal(afterFailure.last_success_at, savedSuccessAt);
  assert.equal(afterFailure.last_http_status, savedHttp);
  assert.equal(afterFailure.last_refresh_failed_at !== null, true);
  assert.equal(afterFailure.last_refresh_error_code, 'REQUEST_TIMEOUT');
  assert.equal(store.versions.length, 1);
  assert.equal(store.chunks.length, chunksAfterSuccess);

  const thirdRun = makeRun({ source_id: source.id });
  store.runs.set(thirdRun.id, thirdRun);
  const successAgain = makeFetchMock({
    [robotsUrl]: robots,
    [pageRequestUrl]: () => htmlResponse(GOOD_HTML),
  });
  await processRun(thirdRun.id, makeTestDeps(store, { pinnedFetch: successAgain.pinnedFetch }).deps);
  assert.equal(store.documents[0].status, 'unchanged');
  assert.equal(store.documents[0].last_refresh_failed_at, null);
  assert.equal(store.documents[0].last_refresh_error_code, null);
  assert.equal(store.versions.length, 1);
});

test('worker processes only target_path_ids for a controlled ingestion batch', async () => {
  const store = new FakeIngestStore();
  const source = makeSource();
  store.sources.set(source.id, source);
  const first = makeApprovedPath(source.id, '/product/first');
  const second = makeApprovedPath(source.id, '/product/second');
  store.paths.push(first, second);
  const run = makeRun({ source_id: source.id, max_pages: 15, target_path_ids: [second.id] });
  store.runs.set(run.id, run);
  const { pinnedFetch, calls } = makeFetchMock({
    [ORIGIN + '/robots.txt']: () => new Response(ROBOTS_ALLOW_ALL, { headers: { 'content-type': 'text/plain' } }),
    [ORIGIN + '/product/second?lang=en']: () =>
      htmlResponse('<html><head><title>Second</title></head><body><p>Second page content for the batch.</p></body></html>'),
  });
  await processRun(run.id, makeTestDeps(store, { pinnedFetch }).deps);

  assert.deepEqual(
    calls.map((call) => call.url),
    [ORIGIN + '/robots.txt', ORIGIN + '/product/second?lang=en'],
  );
  assert.equal(store.documents.length, 1);
  assert.equal(store.documents[0].path, '/product/second');
  assert.equal(store.runs.get(run.id)?.pages_attempted, 1);
  assert.equal(store.runs.get(run.id)?.status, 'succeeded');
});
