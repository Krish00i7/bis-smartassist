import type { SupabaseClient } from '@supabase/supabase-js';
import type { KbEmbedStore, PendingChunk } from './types.ts';

export class EmbedStoreError extends Error {
  operation: string;
  pgCode: string | null;

  constructor(operation: string, pgCode: string | null = null) {
    super('The embedding data request failed.');
    this.name = 'EmbedStoreError';
    this.operation = operation;
    this.pgCode = pgCode;
  }
}

interface DbResult<T> {
  data: T;
  error: { code?: string | null } | null;
}

async function expectResult<T>(operation: string, query: PromiseLike<DbResult<T>>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new EmbedStoreError(operation, error.code ?? null);
  return data;
}

export function createSupabaseKbEmbedStore(client: SupabaseClient): KbEmbedStore {
  return {
    async listPendingChunks(limit: number): Promise<PendingChunk[]> {
      const data = await expectResult(
        'listPendingChunks',
        client.rpc('kb_embedding_candidates_v1', { p_limit: limit }),
      );
      if (!Array.isArray(data)) return [];
      return (data as Record<string, unknown>[]).map((row) => ({
        chunk_id: String(row.chunk_id ?? ''),
        document_version_id: String(row.document_version_id ?? ''),
        document_id: String(row.document_id ?? ''),
        title: String(row.title ?? ''),
        heading_path: String(row.heading_path ?? ''),
        content: String(row.content ?? ''),
        is_synthetic: row.is_synthetic === true,
      }));
    },

    async setChunkEmbedding(chunkId: string, embeddingLiteral: string, model: string): Promise<boolean> {
      const data = await expectResult(
        'setChunkEmbedding',
        client.rpc('kb_chunk_set_embedding_v1', {
          p_chunk_id: chunkId,
          p_embedding: embeddingLiteral,
          p_model: model,
        }),
      );
      return data === true;
    },
  };
}
