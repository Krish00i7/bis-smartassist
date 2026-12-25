import test from 'node:test';
import assert from 'node:assert/strict';
import { GeminiError } from '../../_shared/gemini.ts';
import { createKbEmbedHandler } from '../handler.ts';
import { buildEmbeddingText, embedPendingChunks } from '../worker.ts';
import type { KbEmbedDeps, KbEmbedStore, PendingChunk } from '../types.ts';

const SECRET = 'test-worker-secret-0123456789';

function makeChunk(index: number, overrides: Partial<PendingChunk> = {}): PendingChunk {
  return {
    chunk_id: `00000000-0000-4000-8000-00000000000${index}`,
    document_version_id: '00000000-0000-4000-8000-000000000100',
    document_id: '00000000-0000-4000-8000-000000000200',
    title: 'Synthetic Demo Registration Handbook',
    heading_path: 'Form MM-1',
    content: `Synthetic test content number ${index}.`,
    is_synthetic: true,
    ...overrides,
  };
}

class FakeEmbedStore implements KbEmbedStore {
  pending: PendingChunk[] = [];
  embeddings = new Map<string, { literal: string; model: string }>();
  failChunkId: string | null = null;

  async listPendingChunks(limit: number): Promise<PendingChunk[]> {
    return this.pending.slice(0, limit).map((chunk) => ({ ...chunk }));
  }

  async setChunkEmbedding(chunkId: string, embeddingLiteral: string, model: string): Promise<boolean> {
    if (chunkId === this.failChunkId) throw new Error('store down');
    if (!this.pending.some((chunk) => chunk.chunk_id === chunkId)) return false;
    this.embeddings.set(chunkId, { literal: embeddingLiteral, model });
    return true;
  }
}

function vector(seed: number): number[] {
  return Array.from({ length: 768 }, (_, index) => (index === 0 ? seed : 0));
}

function makeDeps(
  store: FakeEmbedStore,
  options: { configured?: boolean; error?: Error; batchSize?: number; maxChunks?: number } = {},
) {
  const logs: Array<Record<string, unknown>> = [];
  const batches: string[][] = [];
  const deps: KbEmbedDeps = {
    store,
    gemini: {
      isConfigured: options.configured ?? true,
      embeddingModel: 'gemini-embedding-001',
      async embedDocuments(texts: string[]) {
        batches.push(texts);
        if (options.error) throw options.error;
        return texts.map((_, index) => vector(index + 1));
      },
    },
    workerSecret: SECRET,
    config: {
      maxChunks: options.maxChunks ?? 64,
      batchSize: options.batchSize ?? 16,
      now: () => new Date('2026-12-22T10:00:00.000Z'),
    },
    logError: (event) => {
      logs.push(event);
    },
  };
  return { deps, logs, batches };
}

async function call(handler: (req: Request) => Promise<Response>, options: {
  secret?: string | null;
  body?: unknown;
  rawBody?: string;
  method?: string;
} = {}) {
  const headers = new Headers();
  const method = options.method ?? 'POST';
  if (options.secret !== null && method !== 'GET') headers.set('x-kb-worker-secret', options.secret ?? SECRET);
  if (method !== 'GET') headers.set('content-type', 'application/json');
  const body =
    method === 'GET' ? undefined : options.rawBody !== undefined ? options.rawBody : JSON.stringify(options.body ?? {});
  const res = await handler(new Request('https://functions.example.test/kb-embed', { method, headers, body }));
  const text = await res.text();
  return { status: res.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {}, text };
}

test('embedding worker batches pending chunks and stores 768-dimension vectors', async () => {
  const store = new FakeEmbedStore();
  store.pending = [makeChunk(1), makeChunk(2), makeChunk(3)];
  const { deps, batches } = makeDeps(store, { batchSize: 2 });

  const result = await embedPendingChunks(deps, { limit: 10 });
  assert.equal(result.found, 3);
  assert.equal(result.embedded, 3);
  assert.equal(result.failed, 0);
  assert.equal(result.has_more, false);
  assert.equal(batches.length, 2);
  assert.deepEqual(batches[0]?.length, 2);
  assert.deepEqual(batches[1]?.length, 1);
  assert.equal(batches[0]?.[0]?.includes('Synthetic Demo Registration Handbook'), true);
  assert.equal(store.embeddings.size, 3);
  const stored = store.embeddings.get('00000000-0000-4000-8000-000000000001');
  assert.equal(stored?.model, 'gemini-embedding-001');
  assert.equal(JSON.parse(stored?.literal ?? '[]').length, 768);
});

test('embedding worker reports failure codes without hiding batch errors', async () => {
  const store = new FakeEmbedStore();
  store.pending = [makeChunk(1), makeChunk(2)];
  const { deps } = makeDeps(store, {
    error: new GeminiError('GEMINI_RATE_LIMITED', 'rate limited', 429),
    batchSize: 2,
  });

  const result = await embedPendingChunks(deps, { limit: 10 });
  assert.equal(result.found, 2);
  assert.equal(result.embedded, 0);
  assert.equal(result.failed, 2);
  assert.deepEqual(result.errors, [{ code: 'GEMINI_RATE_LIMITED', count: 1 }]);
});

test('embedding worker handles a store failure for one chunk and continues', async () => {
  const store = new FakeEmbedStore();
  store.pending = [makeChunk(1), makeChunk(2)];
  store.failChunkId = '00000000-0000-4000-8000-000000000001';
  const { deps } = makeDeps(store);

  const result = await embedPendingChunks(deps, {});
  assert.equal(result.embedded, 1);
  assert.equal(result.failed, 1);
  assert.deepEqual(result.errors, [{ code: 'STORE_FAILED', count: 1 }]);
});

test('embedding worker returns empty result when there is nothing to embed', async () => {
  const store = new FakeEmbedStore();
  const { deps, batches } = makeDeps(store);
  const result = await embedPendingChunks(deps, {});
  assert.deepEqual(result, { found: 0, embedded: 0, failed: 0, has_more: false, errors: [] });
  assert.equal(batches.length, 0);
});

test('kb-embed requires the worker secret before touching the store', async () => {
  const store = new FakeEmbedStore();
  store.pending = [makeChunk(1)];
  const { deps } = makeDeps(store);
  const handler = createKbEmbedHandler(deps);

  const missing = await call(handler, { secret: null, body: {} });
  assert.equal(missing.status, 401);
  assert.equal((missing.body.error as Record<string, unknown>).code, 'UNAUTHENTICATED');
  assert.equal(missing.text.includes(SECRET), false);

  const wrong = await call(handler, { secret: 'wrong', body: {} });
  assert.equal(wrong.status, 401);

  const get = await call(handler, { method: 'GET' });
  assert.equal(get.status, 405);
  assert.equal(store.embeddings.size, 0);
});

test('kb-embed rejects missing AI configuration and invalid payloads', async () => {
  const store = new FakeEmbedStore();
  store.pending = [makeChunk(1)];
  const notConfigured = createKbEmbedHandler(makeDeps(store, { configured: false }).deps);
  const disabled = await call(notConfigured, { body: {} });
  assert.equal(disabled.status, 503);
  assert.equal((disabled.body.error as Record<string, unknown>).code, 'AI_NOT_CONFIGURED');

  const handler = createKbEmbedHandler(makeDeps(store).deps);
  const extra = await call(handler, { body: { extra: true } });
  assert.equal(extra.status, 400);
  const badLimit = await call(handler, { body: { limit: 500 } });
  assert.equal(badLimit.status, 400);
  const fractional = await call(handler, { body: { limit: 1.5 } });
  assert.equal(fractional.status, 400);
  const badJson = await call(handler, { rawBody: '{bad' });
  assert.equal(badJson.status, 400);
  assert.equal(store.embeddings.size, 0);
});

test('kb-embed succeeds with a valid secret and limit', async () => {
  const store = new FakeEmbedStore();
  store.pending = [makeChunk(1), makeChunk(2)];
  const handler = createKbEmbedHandler(makeDeps(store, { batchSize: 1 }).deps);

  const res = await call(handler, { body: { limit: 1 } });
  assert.equal(res.status, 200);
  const data = res.body.data as Record<string, unknown>;
  assert.equal(data.found, 1);
  assert.equal(data.embedded, 1);
  assert.equal(data.has_more, true);
  assert.equal(store.embeddings.size, 1);
});

test('embedding text includes the title and section and is capped', () => {
  const text = buildEmbeddingText(makeChunk(1, { content: 'x'.repeat(9000) }));
  assert.equal(text.length <= 8000, true);
  assert.match(text, /^Title: Synthetic Demo Registration Handbook\nSection: Form MM-1/);
});
