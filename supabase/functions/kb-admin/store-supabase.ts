import { StoreError } from './errors.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AuditInsert,
  KbDocumentRow,
  KbDocumentSummary,
  KbDocumentVersionSummary,
  KbFailedDocumentSummary,
  KbIngestionRunRow,
  KbRunCreateInput,
  KbRunWithSource,
  KbSourcePathRow,
  KbSourceRow,
  KbStore,
  LatestDocumentVersion,
  ListDocumentsOptions,
  ListErrorRunsOptions,
  ListFailedDocumentsOptions,
  ListRunsOptions,
  PathCreateRpcInput,
  PathDeleteRpcInput,
  PathSetStatusRpcInput,
  PathStatusCountRow,
  PathUpdateRpcInput,
  PathVerifyEvidenceRpcInput,
  ProfileRoleRow,
  RpcWriteOutcome,
  RunFailureUpdate,
  SourceCreateRpcInput,
  SourceDeleteRpcInput,
  SourceSetStatusRpcInput,
  SourceUpdateRpcInput,
  WriteOutcomeStatus,
} from './types.ts';

interface DbResult<T> {
  data: T;
  error: { code?: string | null; message?: string | null } | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function expectResult<T>(operation: string, query: PromiseLike<DbResult<T>>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new StoreError(operation, error.code ?? null);
  return data;
}

const WRITE_OUTCOMES: ReadonlySet<string> = new Set([
  'created',
  'updated',
  'unchanged',
  'deleted',
  'not_found',
  'conflict',
  'rejected',
  'in_use',
]);

function parseWriteOutcome<Row>(operation: string, data: unknown): RpcWriteOutcome<Row> {
  if (!isRecord(data)) throw new StoreError(operation, '22P02');
  const rawOutcome = data.outcome;
  if (typeof rawOutcome !== 'string' || !WRITE_OUTCOMES.has(rawOutcome)) {
    throw new StoreError(operation, '22P02');
  }
  const outcome: RpcWriteOutcome<Row> = { outcome: rawOutcome as WriteOutcomeStatus };
  if (data.row !== undefined && data.row !== null) {
    if (!isRecord(data.row)) throw new StoreError(operation, '22P02');
    outcome.row = data.row as unknown as Row;
  }
  if (typeof data.reason === 'string') outcome.reason = data.reason;
  if (Array.isArray(data.reason_codes)) {
    const codes = data.reason_codes.filter((code): code is string => typeof code === 'string');
    outcome.reason_codes = codes;
  }
  if (typeof data.current_updated_at === 'string') outcome.current_updated_at = data.current_updated_at;
  if (typeof data.runs === 'number') outcome.runs = data.runs;
  if (typeof data.documents === 'number') outcome.documents = data.documents;
  if (typeof data.id === 'string') outcome.id = data.id;
  if (typeof data.cascaded_paths === 'number') outcome.cascaded_paths = data.cascaded_paths;
  if (typeof data.audit_id === 'string') outcome.audit_id = data.audit_id;
  return outcome;
}

function extractSourceName(embedded: unknown): string | null {
  if (Array.isArray(embedded)) {
    const first = embedded[0];
    return isRecord(first) && typeof first.name === 'string' ? first.name : null;
  }
  if (isRecord(embedded) && typeof embedded.name === 'string') return embedded.name;
  return null;
}

function mapRunRow(row: Record<string, unknown>): KbRunWithSource {
  const { kb_sources, ...rest } = row;
  return {
    ...(rest as unknown as KbIngestionRunRow),
    source_name: extractSourceName(kb_sources),
  };
}

const DOCUMENT_SELECT =
  'id, source_id, path_id, path, url, title, content_type, status, last_http_status, ' +
  'first_seen_run_id, last_run_id, first_seen_at, last_fetched_at, last_success_at, ' +
  'last_refresh_failed_at, last_refresh_error_code, created_at, updated_at, ' +
  'kb_sources(name)';

const RUN_SELECT =
  'id, source_id, trigger_type, status, requested_by, max_pages, request_delay_ms, target_path_ids, ' +
  'pages_attempted, pages_succeeded, pages_failed, pages_skipped, documents_created, ' +
  'documents_updated, documents_unchanged, chunks_created, errors, error_message, ' +
  'started_at, finished_at, created_at, updated_at, kb_sources(name)';

const DOCUMENT_VERSION_SUMMARY_SELECT =
  'id, document_id, run_id, version_number, content_sha256, title, language, ' +
  'word_count, char_count, http_status, fetched_at, created_at';

export function createSupabaseKbStore(client: SupabaseClient): KbStore {
  async function callWriteRpc<Row>(
    operation: string,
    fn: string,
    params: Record<string, unknown>,
  ): Promise<RpcWriteOutcome<Row>> {
    const data = await expectResult(operation, client.rpc(fn, params));
    return parseWriteOutcome<Row>(operation, data);
  }

  const store: KbStore = {
    async getProfileRole(userId: string): Promise<ProfileRoleRow | null> {
      const data = await expectResult(
        'getProfileRole',
        client.from('profiles').select('role').eq('id', userId).maybeSingle(),
      );
      return (data as ProfileRoleRow | null) ?? null;
    },

    async listSources(): Promise<KbSourceRow[]> {
      const data = await expectResult(
        'listSources',
        client.from('kb_sources').select('*').order('created_at', { ascending: false }),
      );
      return (data as KbSourceRow[] | null) ?? [];
    },

    async getSource(id: string): Promise<KbSourceRow | null> {
      const data = await expectResult(
        'getSource',
        client.from('kb_sources').select('*').eq('id', id).maybeSingle(),
      );
      return (data as KbSourceRow | null) ?? null;
    },

    async createSource(input: SourceCreateRpcInput): Promise<RpcWriteOutcome<KbSourceRow>> {
      return callWriteRpc<KbSourceRow>('createSource', 'kb_admin_source_create_v1', {
        p_actor: input.actorId,
        p_name: input.name,
        p_attribution_name: input.attribution_name,
        p_attribution_text: input.attribution_text,
        p_terms_url: input.terms_url,
        p_review_note: input.review_note,
      });
    },

    async updateSource(input: SourceUpdateRpcInput): Promise<RpcWriteOutcome<KbSourceRow>> {
      return callWriteRpc<KbSourceRow>('updateSource', 'kb_admin_source_update_v1', {
        p_actor: input.actorId,
        p_source_id: input.sourceId,
        p_expected_updated_at: input.expectedUpdatedAt,
        p_patch: input.patch,
      });
    },

    async setSourceStatus(input: SourceSetStatusRpcInput): Promise<RpcWriteOutcome<KbSourceRow>> {
      return callWriteRpc<KbSourceRow>('setSourceStatus', 'kb_admin_source_set_status_v1', {
        p_actor: input.actorId,
        p_source_id: input.sourceId,
        p_expected_updated_at: input.expectedUpdatedAt,
        p_to_status: input.toStatus,
      });
    },

    async deleteSource(input: SourceDeleteRpcInput): Promise<RpcWriteOutcome<KbSourceRow>> {
      return callWriteRpc<KbSourceRow>('deleteSource', 'kb_admin_source_delete_v1', {
        p_actor: input.actorId,
        p_source_id: input.sourceId,
        p_expected_updated_at: input.expectedUpdatedAt,
      });
    },

    async listPathsBySource(sourceId: string): Promise<KbSourcePathRow[]> {
      const data = await expectResult(
        'listPathsBySource',
        client
          .from('kb_source_paths')
          .select('*')
          .eq('source_id', sourceId)
          .order('path', { ascending: true }),
      );
      return (data as KbSourcePathRow[] | null) ?? [];
    },

    async listPathStatusRows(): Promise<PathStatusCountRow[]> {
      const data = await expectResult(
        'listPathStatusRows',
        client.from('kb_source_paths').select('source_id, status'),
      );
      return (data as PathStatusCountRow[] | null) ?? [];
    },

    async getPath(id: string): Promise<KbSourcePathRow | null> {
      const data = await expectResult(
        'getPath',
        client.from('kb_source_paths').select('*').eq('id', id).maybeSingle(),
      );
      return (data as KbSourcePathRow | null) ?? null;
    },

    async createPath(input: PathCreateRpcInput): Promise<RpcWriteOutcome<KbSourcePathRow>> {
      return callWriteRpc<KbSourcePathRow>('createPath', 'kb_admin_path_create_v1', {
        p_actor: input.actorId,
        p_source_id: input.sourceId,
        p_path: input.path,
      });
    },

    async updatePath(input: PathUpdateRpcInput): Promise<RpcWriteOutcome<KbSourcePathRow>> {
      return callWriteRpc<KbSourcePathRow>('updatePath', 'kb_admin_path_update_v1', {
        p_actor: input.actorId,
        p_path_id: input.pathId,
        p_expected_updated_at: input.expectedUpdatedAt,
        p_patch: input.patch,
      });
    },

    async verifyPathEvidence(
      input: PathVerifyEvidenceRpcInput,
    ): Promise<RpcWriteOutcome<KbSourcePathRow>> {
      return callWriteRpc<KbSourcePathRow>('verifyPathEvidence', 'kb_admin_path_verify_evidence_v1', {
        p_actor: input.actorId,
        p_path_id: input.pathId,
        p_expected_updated_at: input.expectedUpdatedAt,
        p_check: input.check,
        p_decision: input.decision,
        p_evidence_url: input.evidenceUrl,
      });
    },

    async setPathStatus(input: PathSetStatusRpcInput): Promise<RpcWriteOutcome<KbSourcePathRow>> {
      return callWriteRpc<KbSourcePathRow>('setPathStatus', 'kb_admin_path_set_status_v1', {
        p_actor: input.actorId,
        p_path_id: input.pathId,
        p_expected_updated_at: input.expectedUpdatedAt,
        p_to_status: input.toStatus,
      });
    },

    async deletePath(input: PathDeleteRpcInput): Promise<RpcWriteOutcome<KbSourcePathRow>> {
      return callWriteRpc<KbSourcePathRow>('deletePath', 'kb_admin_path_delete_v1', {
        p_actor: input.actorId,
        p_path_id: input.pathId,
        p_expected_updated_at: input.expectedUpdatedAt,
      });
    },

    async insertAudit(entry: AuditInsert): Promise<void> {
      const { error } = await client.from('kb_audit_log').insert(entry);
      if (error) throw new StoreError('insertAudit', error.code ?? null);
    },

    async insertQueuedRun(input: KbRunCreateInput): Promise<KbIngestionRunRow> {
      const data = await expectResult(
        'insertQueuedRun',
        client
          .from('kb_ingestion_runs')
          .insert({
            source_id: input.sourceId,
            trigger_type: 'manual',
            status: 'queued',
            requested_by: input.requestedBy,
            max_pages: input.maxPages,
            request_delay_ms: input.requestDelayMs,
            target_path_ids: input.targetPathIds ?? null,
          })
          .select('*')
          .single(),
      );
      return data as KbIngestionRunRow;
    },

    async hasActiveRun(): Promise<boolean> {
      const data = await expectResult(
        'hasActiveRun',
        client.from('kb_ingestion_runs').select('id').in('status', ['queued', 'running']).limit(1),
      );
      return Array.isArray(data) && data.length > 0;
    },

    async markRunDispatchFailed(input: RunFailureUpdate): Promise<void> {
      await expectResult(
        'markRunDispatchFailed',
        client
          .from('kb_ingestion_runs')
          .update({
            status: 'failed',
            finished_at: input.finishedAt,
            error_message: input.errorMessage,
            errors: [input.errorEntry],
          })
          .eq('id', input.runId)
          .eq('status', 'queued'),
      );
    },

    async listRuns(options: ListRunsOptions): Promise<KbRunWithSource[]> {
      let query = client
        .from('kb_ingestion_runs')
        .select(RUN_SELECT)
        .order('created_at', { ascending: false })
        .range(options.offset, options.offset + options.limit - 1);
      if (options.sourceId) query = query.eq('source_id', options.sourceId);
      const data = await expectResult('listRuns', query);
      return ((data as Record<string, unknown>[] | null) ?? []).map(mapRunRow);
    },

    async getRun(id: string): Promise<KbRunWithSource | null> {
      const data = await expectResult(
        'getRun',
        client.from('kb_ingestion_runs').select(RUN_SELECT).eq('id', id).maybeSingle(),
      );
      return data ? mapRunRow(data as unknown as Record<string, unknown>) : null;
    },

    async listErrorRuns(options: ListErrorRunsOptions): Promise<KbRunWithSource[]> {
      let query = client
        .from('kb_ingestion_runs')
        .select(RUN_SELECT)
        .order('created_at', { ascending: false })
        .limit(options.runId ? 1 : options.scanLimit);
      if (options.runId) query = query.eq('id', options.runId);
      if (options.sourceId) query = query.eq('source_id', options.sourceId);
      const data = await expectResult('listErrorRuns', query);
      return ((data as Record<string, unknown>[] | null) ?? []).map(mapRunRow);
    },

    async listDocuments(options: ListDocumentsOptions): Promise<KbDocumentSummary[]> {
      let query = client
        .from('kb_documents')
        .select(DOCUMENT_SELECT)
        .order('created_at', { ascending: false })
        .range(options.offset, options.offset + options.limit - 1);
      if (options.sourceId) query = query.eq('source_id', options.sourceId);
      if (options.status) query = query.eq('status', options.status);
      const rows = await expectResult('listDocuments', query);
      const docs = ((rows as Record<string, unknown>[] | null) ?? []).map((row) => {
        const { kb_sources, ...rest } = row;
        return {
          document: rest as unknown as KbDocumentRow,
          source_name: extractSourceName(kb_sources),
        };
      });
      if (docs.length === 0) return [];

      const docIds = docs.map((entry) => entry.document.id);
      const versionsData = await expectResult(
        'listDocumentVersionsForDocuments',
        client
          .from('kb_document_versions')
          .select('id, document_id, version_number, created_at, content_sha256, kb_chunks(count)')
          .in('document_id', docIds)
          .order('version_number', { ascending: false }),
      );
      const latestByDoc = new Map<string, LatestDocumentVersion>();
      for (const raw of (versionsData as Record<string, unknown>[] | null) ?? []) {
        const documentId = typeof raw.document_id === 'string' ? raw.document_id : null;
        if (!documentId || latestByDoc.has(documentId)) continue;
        const chunks = raw.kb_chunks;
        let chunkCount = 0;
        if (Array.isArray(chunks) && chunks.length > 0 && isRecord(chunks[0])) {
          chunkCount = Number(chunks[0].count ?? 0);
        } else if (isRecord(chunks)) {
          chunkCount = Number(chunks.count ?? 0);
        }
        latestByDoc.set(documentId, {
          id: String(raw.id ?? ''),
          version_number: Number(raw.version_number ?? 0),
          created_at: String(raw.created_at ?? ''),
          content_sha256: String(raw.content_sha256 ?? ''),
          chunk_count: Number.isFinite(chunkCount) ? chunkCount : 0,
        });
      }

      return docs.map((entry) => ({
        ...entry.document,
        source_name: entry.source_name,
        latest_version: latestByDoc.get(entry.document.id) ?? null,
      }));
    },

    async getDocument(id: string): Promise<KbDocumentRow | null> {
      const data = await expectResult(
        'getDocument',
        client.from('kb_documents').select('*').eq('id', id).maybeSingle(),
      );
      return (data as KbDocumentRow | null) ?? null;
    },

    async listDocumentVersions(documentId: string): Promise<KbDocumentVersionSummary[]> {
      const data = await expectResult(
        'listDocumentVersions',
        client
          .from('kb_document_versions')
          .select(DOCUMENT_VERSION_SUMMARY_SELECT)
          .eq('document_id', documentId)
          .order('version_number', { ascending: false }),
      );
      return (data as KbDocumentVersionSummary[] | null) ?? [];
    },

    async listFailedDocuments(
      options: ListFailedDocumentsOptions,
    ): Promise<KbFailedDocumentSummary[]> {
      let query = client
        .from('kb_documents')
        .select(
          'id, source_id, path, url, status, last_http_status, last_fetched_at, last_run_id, updated_at, kb_sources(name)',
        )
        .eq('status', 'failed')
        .order('updated_at', { ascending: false })
        .limit(options.limit);
      if (options.sourceId) query = query.eq('source_id', options.sourceId);
      if (options.runId) {
        query = query.or(
          'last_run_id.eq.' + options.runId + ',first_seen_run_id.eq.' + options.runId,
        );
      }
      const rows = await expectResult('listFailedDocuments', query);
      return ((rows as Record<string, unknown>[] | null) ?? []).map((row) => {
        const { kb_sources, ...rest } = row;
        return {
          ...(rest as unknown as Omit<KbFailedDocumentSummary, 'source_name'>),
          source_name: extractSourceName(kb_sources),
        };
      });
    },
  };

  return store;
}
