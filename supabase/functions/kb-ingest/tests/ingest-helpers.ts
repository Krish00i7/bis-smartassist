import type {
  ChunkInsert,
  KbDocumentRow,
  KbIngestDeps,
  KbIngestStore,
  KbIngestionRunRow,
  KbSourcePathRow,
  KbSourceRow,
  KbVersionHead,
  DocumentInsert,
  DocumentPatch,
  PinnedFetch,
  RunUpdatePatch,
  VersionInsert,
} from '../types.ts';

function clone<T>(value: T): T {
  return structuredClone(value);
}

export function makeRun(overrides: Partial<KbIngestionRunRow> = {}): KbIngestionRunRow {
  const timestamp = '2026-12-21T09:00:00.000Z';
  return {
    id: crypto.randomUUID(),
    source_id: crypto.randomUUID(),
    trigger_type: 'manual',
    status: 'queued',
    requested_by: '11111111-1111-4111-8111-111111111111',
    max_pages: 15,
    request_delay_ms: 1000,
    pages_attempted: 0,
    pages_succeeded: 0,
    pages_failed: 0,
    pages_skipped: 0,
    documents_created: 0,
    documents_updated: 0,
    documents_unchanged: 0,
    chunks_created: 0,
    errors: [],
    error_message: null,
    started_at: null,
    finished_at: null,
    created_at: timestamp,
    updated_at: timestamp,
    ...overrides,
  };
}

export function makeSource(overrides: Partial<KbSourceRow> = {}): KbSourceRow {
  return {
    id: crypto.randomUUID(),
    name: 'BIS Product Overview',
    status: 'approved',
    include_pdf: false,
    attribution_name: 'Bureau of Indian Standards',
    attribution_text: 'Public BIS product overview pages, manually approved for collection.',
    terms_url: 'https://www.bis.gov.in/terms',
    review_note: '',
    created_at: '2026-12-20T09:00:00.000Z',
    updated_at: '2026-12-20T09:00:00.000Z',
    ...overrides,
  };
}

export function makeApprovedPath(sourceId: string, path: string): KbSourcePathRow {
  return {
    id: crypto.randomUUID(),
    source_id: sourceId,
    path,
    status: 'approved',
    public_access_status: 'verified',
    public_access_checked_at: '2026-12-18T00:00:00.000Z',
    public_access_verified_by: '11111111-1111-4111-8111-111111111111',
    public_access_evidence_url: '',
    collection_permission_basis: 'written_permission',
    collection_permission_reference: 'Permission letter BIS/LEGAL/2026/001 from BIS legal cell',
    collection_permission_recorded_at: '2026-12-18T00:00:00.000Z',
    collection_evidence_verified_by: '11111111-1111-4111-8111-111111111111',
    collection_evidence_verified_at: '2026-12-18T00:00:00.000Z',
    ai_processing_permission_basis: 'written_permission',
    ai_processing_permission_reference: 'Permission letter BIS/LEGAL/2026/001 clause 4 AI storage',
    ai_processing_permission_recorded_at: '2026-12-18T00:00:00.000Z',
    ai_evidence_verified_by: '11111111-1111-4111-8111-111111111111',
    ai_evidence_verified_at: '2026-12-18T00:00:00.000Z',
    created_at: '2026-12-18T00:00:00.000Z',
    updated_at: '2026-12-18T00:00:00.000Z',
  };
}

type FakeVersion = VersionInsert & { id: string };

export class FakeIngestStore implements KbIngestStore {
  runs = new Map<string, KbIngestionRunRow>();
  sources = new Map<string, KbSourceRow>();
  paths: KbSourcePathRow[] = [];
  documents: KbDocumentRow[] = [];
  versions: FakeVersion[] = [];
  chunks: ChunkInsert[] = [];
  deletedVersions: string[] = [];
  runUpdates: Array<{ id: string; patch: RunUpdatePatch }> = [];
  private tick = 0;

  private nowIso(): string {
    this.tick += 1;
    return new Date(Date.parse('2026-12-21T09:10:00.000Z') + this.tick * 1000).toISOString();
  }

  async getRun(id: string): Promise<KbIngestionRunRow | null> {
    const run = this.runs.get(id);
    return run ? clone(run) : null;
  }

  async claimRun(id: string, startedAt: string): Promise<KbIngestionRunRow | null> {
    const run = this.runs.get(id);
    if (!run || run.status !== 'queued') return null;
    run.status = 'running';
    run.started_at = startedAt;
    run.updated_at = this.nowIso();
    return clone(run);
  }

  async updateRun(id: string, patch: RunUpdatePatch): Promise<void> {
    this.runUpdates.push({ id, patch: clone(patch) });
    const run = this.runs.get(id);
    if (!run) return;
    Object.assign(run, clone(patch));
    run.updated_at = this.nowIso();
  }

  async getSource(id: string): Promise<KbSourceRow | null> {
    const source = this.sources.get(id);
    return source ? clone(source) : null;
  }

  async listPathsBySource(sourceId: string): Promise<KbSourcePathRow[]> {
    return this.paths.filter((row) => row.source_id === sourceId).map(clone);
  }

  async getDocumentByUrl(sourceId: string, url: string): Promise<KbDocumentRow | null> {
    const doc = this.documents.find((row) => row.source_id === sourceId && row.url === url);
    return doc ? clone(doc) : null;
  }

  async insertDocument(input: DocumentInsert): Promise<KbDocumentRow> {
    const timestamp = this.nowIso();
    const doc: KbDocumentRow = {
      ...input,
      id: crypto.randomUUID(),
      last_refresh_failed_at: null,
      last_refresh_error_code: null,
      created_at: timestamp,
      updated_at: timestamp,
    };
    this.documents.push(doc);
    return clone(doc);
  }

  async updateDocument(id: string, patch: DocumentPatch): Promise<void> {
    const doc = this.documents.find((row) => row.id === id);
    if (!doc) return;
    Object.assign(doc, clone(patch));
    doc.updated_at = this.nowIso();
  }

  async getLatestVersion(documentId: string): Promise<KbVersionHead | null> {
    const versions = this.versions
      .filter((version) => version.document_id === documentId)
      .slice()
      .sort((a, b) => b.version_number - a.version_number);
    const latest = versions[0];
    if (!latest) return null;
    return { id: latest.id, version_number: latest.version_number, content_sha256: latest.content_sha256 };
  }

  async insertVersion(input: VersionInsert): Promise<string> {
    const id = crypto.randomUUID();
    this.versions.push({ ...clone(input), id });
    return id;
  }

  async insertChunks(versionId: string, chunks: Omit<ChunkInsert, 'document_version_id'>[]): Promise<void> {
    for (const chunk of chunks) {
      this.chunks.push({ ...clone(chunk), document_version_id: versionId });
    }
  }

  async deleteVersion(versionId: string): Promise<void> {
    this.deletedVersions.push(versionId);
    this.versions = this.versions.filter((version) => version.id !== versionId);
    this.chunks = this.chunks.filter((chunk) => chunk.document_version_id !== versionId);
  }
}

export interface FetchCall {
  url: string;
  address: string;
  hostname: string;
  path: string;
  headers: Record<string, string>;
}

export type RouteHandler = (call: FetchCall) => Response | Promise<Response>;

export function makeFetchMock(routes: Record<string, RouteHandler | (() => Response)>) {
  const calls: FetchCall[] = [];
  const pinnedFetch: PinnedFetch = async (request) => {
    const url = `https://${request.hostname}${request.path}`;
    const call: FetchCall = {
      url,
      address: request.address,
      hostname: request.hostname,
      path: request.path,
      headers: { ...request.headers },
    };
    calls.push(call);
    const route = routes[url];
    if (!route) {
      throw new Error('Unexpected fetch: ' + url);
    }
    const response =
      typeof route === 'function' && route.length === 1
        ? await (route as RouteHandler)(call)
        : await (route as () => Response)();
    const body = new Uint8Array(await response.arrayBuffer());
    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });
    return { status: response.status, headers, body };
  };
  return { pinnedFetch, calls };
}

export function htmlResponse(
  body: string,
  options: { status?: number; contentType?: string; headers?: Record<string, string> } = {},
): Response {
  return new Response(body, {
    status: options.status ?? 200,
    headers: {
      'content-type': options.contentType ?? 'text/html; charset=utf-8',
      ...(options.headers ?? {}),
    },
  });
}

export const GOOD_HTML = `<!doctype html>
<html>
  <head><title>BIS Product Overview</title><style>.hidden { display: none; }</style></head>
  <body>
    <header><a href="/">BIS Home</a></header>
    <nav><a href="/products">Products navigation</a></nav>
    <main>
      <h1>Product Overview</h1>
      <p>Bureau of Indian Standards &amp; product certification overview text.</p>
      <p>This page explains the certification process for public readers.</p>
    </main>
    <footer>Copyright footer links</footer>
    <script>console.log('tracking script text');</script>
  </body>
</html>`;

export const ROBOTS_ALLOW_ALL = 'User-agent: *\nAllow: /\nCrawl-delay: 1\n';

export interface TestDeps {
  deps: KbIngestDeps;
  store: FakeIngestStore;
  clock: { value: number };
  sleeps: number[];
  scheduled: Array<Promise<void>>;
  logs: Array<Record<string, unknown>>;
}

export function makeTestDeps(
  store: FakeIngestStore,
  options: {
    pinnedFetch: KbIngestDeps['pinnedFetch'];
    resolveHost?: KbIngestDeps['resolveHost'];
    timeBudgetMs?: number;
    userAgent?: string;
    workerSecret?: string;
    ingestEnabled?: boolean;
    nowStart?: number;
  },
): TestDeps {
  const clock = { value: options.nowStart ?? Date.parse('2026-12-21T09:00:00.000Z') };
  const sleeps: number[] = [];
  const scheduled: Array<Promise<void>> = [];
  const logs: Array<Record<string, unknown>> = [];
  const deps: KbIngestDeps = {
    store,
    workerSecret: options.workerSecret ?? 'test-worker-secret-0123456789',
    ingestEnabled: options.ingestEnabled ?? true,
    config: {
      userAgent: options.userAgent ?? 'BISSmartAssistBot/1.0 (+https://preview.example.test)',
      maxHtmlBytes: 1024 * 1024,
      timeBudgetMs: options.timeBudgetMs ?? 120000,
      requestTimeoutMs: 5000,
      now: () => new Date(clock.value),
    },
    resolveHost: options.resolveHost ?? (async () => ['93.184.216.34']),
    pinnedFetch: options.pinnedFetch,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock.value += ms;
    },
    schedule: (task) => {
      const promise = Promise.resolve().then(task);
      scheduled.push(promise);
    },
    logError: (event) => {
      logs.push(event);
    },
  };
  return { deps, store, clock, sleeps, scheduled, logs };
}

export async function flushScheduled(testDeps: TestDeps): Promise<void> {
  await Promise.all(testDeps.scheduled);
}
