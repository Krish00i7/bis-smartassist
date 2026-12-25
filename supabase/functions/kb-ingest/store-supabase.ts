import type { SupabaseClient } from '@supabase/supabase-js';
import { StoreError } from './errors.ts';
import type {
  ChunkInsert,
  DocumentInsert,
  DocumentPatch,
  KbDocumentRow,
  KbIngestStore,
  KbIngestionRunRow,
  KbSourcePathRow,
  KbSourceRow,
  KbVersionHead,
  RunUpdatePatch,
  VersionInsert,
} from './types.ts';

interface DbResult<T> {
  data: T;
  error: { code?: string | null } | null;
}

function isRecordForStore(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function expectStoreResult<T>(operation: string, query: PromiseLike<DbResult<T>>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new StoreError(operation, error.code ?? null);
  return data;
}

const CHUNK_INSERT_BATCH = 100;

export function createSupabaseKbIngestStore(client: SupabaseClient): KbIngestStore {
  return {
    async getRun(id: string): Promise<KbIngestionRunRow | null> {
      const data = await expectStoreResult(
        'getRun',
        client.from('kb_ingestion_runs').select('*').eq('id', id).maybeSingle(),
      );
      return (data as KbIngestionRunRow | null) ?? null;
    },

    async claimRun(id: string, startedAt: string): Promise<KbIngestionRunRow | null> {
      const data = await expectStoreResult(
        'claimRun',
        client
          .from('kb_ingestion_runs')
          .update({ status: 'running', started_at: startedAt })
          .eq('id', id)
          .eq('status', 'queued')
          .select('*')
          .maybeSingle(),
      );
      if (!data || !isRecordForStore(data)) return null;
      return data as unknown as KbIngestionRunRow;
    },

    async updateRun(id: string, patch: RunUpdatePatch): Promise<void> {
      await expectStoreResult(
        'updateRun',
        client.from('kb_ingestion_runs').update(patch).eq('id', id),
      );
    },

    async getSource(id: string): Promise<KbSourceRow | null> {
      const data = await expectStoreResult(
        'getSource',
        client.from('kb_sources').select('*').eq('id', id).maybeSingle(),
      );
      return (data as KbSourceRow | null) ?? null;
    },

    async listPathsBySource(sourceId: string): Promise<KbSourcePathRow[]> {
      const data = await expectStoreResult(
        'listPathsBySource',
        client.from('kb_source_paths').select('*').eq('source_id', sourceId).order('path', { ascending: true }),
      );
      return (data as KbSourcePathRow[] | null) ?? [];
    },

    async getDocumentByUrl(sourceId: string, url: string): Promise<KbDocumentRow | null> {
      const data = await expectStoreResult(
        'getDocumentByUrl',
        client
          .from('kb_documents')
          .select('*')
          .eq('source_id', sourceId)
          .eq('url', url)
          .maybeSingle(),
      );
      return (data as KbDocumentRow | null) ?? null;
    },

    async insertDocument(input: DocumentInsert): Promise<KbDocumentRow> {
      const data = await expectStoreResult(
        'insertDocument',
        client.from('kb_documents').insert(input).select('*').single(),
      );
      return data as KbDocumentRow;
    },

    async updateDocument(id: string, patch: DocumentPatch): Promise<void> {
      await expectStoreResult(
        'updateDocument',
        client.from('kb_documents').update(patch).eq('id', id),
      );
    },

    async getLatestVersion(documentId: string): Promise<KbVersionHead | null> {
      const data = await expectStoreResult(
        'getLatestVersion',
        client
          .from('kb_document_versions')
          .select('id, version_number, content_sha256')
          .eq('document_id', documentId)
          .order('version_number', { ascending: false })
          .limit(1)
          .maybeSingle(),
      );
      return (data as KbVersionHead | null) ?? null;
    },

    async insertVersion(input: VersionInsert): Promise<string> {
      const data = await expectStoreResult(
        'insertVersion',
        client.from('kb_document_versions').insert(input).select('id').single(),
      );
      const id = (data as { id?: unknown } | null)?.id;
      if (typeof id !== 'string') throw new StoreError('insertVersion', '22P02');
      return id;
    },

    async insertChunks(
      versionId: string,
      chunks: Omit<ChunkInsert, 'document_version_id'>[],
    ): Promise<void> {
      for (let offset = 0; offset < chunks.length; offset += CHUNK_INSERT_BATCH) {
        const batch = chunks.slice(offset, offset + CHUNK_INSERT_BATCH).map((chunk) => ({
          ...chunk,
          document_version_id: versionId,
        }));
        await expectStoreResult(
          'insertChunks',
          client.from('kb_chunks').insert(batch),
        );
      }
    },

    async deleteVersion(versionId: string): Promise<void> {
      await expectStoreResult(
        'deleteVersion',
        client.from('kb_document_versions').delete().eq('id', versionId),
      );
    },
  };
}
