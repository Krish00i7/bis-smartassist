import { getSupabaseClient, getSupabasePublicConfig, supabaseConfigError } from './supabase';

/**
 * Typed client for the deployed kb-admin Edge Function.
 *
 * All Knowledge Base data goes through this function with the signed-in
 * Supabase session. kb_* tables are never read or written from the browser.
 * Tokens and publishable keys stay in local variables for the request only.
 */

export type SourceStatus = 'draft' | 'approved' | 'paused';
export type PathStatus = 'pending' | 'approved' | 'rejected';
export type PublicAccessStatus = 'not_checked' | 'verified' | 'blocked';
export type CollectionBasis =
  | 'not_established'
  | 'written_permission'
  | 'terms_allow_collection'
  | 'legal_advice';
export type AiBasis =
  | 'not_established'
  | 'written_permission'
  | 'terms_allow_ai_processing'
  | 'legal_advice';
export type EvidenceCheck = 'public_access' | 'collection' | 'ai_processing';
export type EvidenceDecision = 'verified' | 'blocked' | 'unverified';
export type DocumentStatus = 'discovered' | 'fetched' | 'unchanged' | 'failed' | 'skipped' | 'blocked';

export interface KbPathCounts {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
}

export interface KbSourceRow {
  id: string;
  name: string;
  status: SourceStatus;
  attribution_name: string;
  attribution_text: string;
  terms_url: string;
  review_note: string;
  include_pdf: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface KbSource extends KbSourceRow {
  path_counts: KbPathCounts;
}

export interface KbSourcePathRow {
  id: string;
  source_id: string;
  path: string;
  status: PathStatus;
  public_access_status: PublicAccessStatus;
  public_access_checked_at: string | null;
  public_access_verified_by: string | null;
  public_access_evidence_url: string;
  collection_permission_basis: CollectionBasis;
  collection_permission_reference: string;
  collection_permission_recorded_at: string | null;
  collection_evidence_verified_by: string | null;
  collection_evidence_verified_at: string | null;
  ai_processing_permission_basis: AiBasis;
  ai_processing_permission_reference: string;
  ai_processing_permission_recorded_at: string | null;
  ai_evidence_verified_by: string | null;
  ai_evidence_verified_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface KbRunSummary {
  id: string;
  source_id: string;
  source_name: string | null;
  trigger_type: string;
  status: string;
  requested_by: string | null;
  max_pages: number;
  request_delay_ms: number;
  pages_attempted: number;
  pages_succeeded: number;
  pages_failed: number;
  pages_skipped: number;
  documents_created: number;
  documents_updated: number;
  documents_unchanged: number;
  chunks_created: number;
  error_message: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
  error_count: number;
}

export interface KbRunErrorEntry {
  url?: string;
  stage?: string;
  code?: string;
  message?: string;
  at?: string;
}

export interface KbRunDetail extends Omit<KbRunSummary, 'error_count'> {
  errors: KbRunErrorEntry[];
  error_count: number;
}

export interface KbDocumentSummary {
  id: string;
  source_id: string;
  source_name: string | null;
  path_id: string;
  path: string;
  url: string;
  title: string;
  content_type: string;
  status: DocumentStatus;
  last_http_status: number | null;
  first_seen_run_id: string | null;
  last_run_id: string | null;
  first_seen_at: string;
  last_fetched_at: string | null;
  last_success_at: string | null;
  last_refresh_failed_at?: string | null;
  last_refresh_error_code?: string | null;
  created_at: string;
  updated_at: string;
  latest_version: {
    id: string;
    version_number: number;
    created_at: string;
    content_sha256: string;
    chunk_count: number;
  } | null;
}

export interface KbDocumentHeader {
  id: string;
  source_id: string;
  path: string;
  url: string;
  title: string;
  status: DocumentStatus;
  last_http_status: number | null;
  last_fetched_at: string | null;
  last_success_at: string | null;
  last_refresh_failed_at?: string | null;
  last_refresh_error_code?: string | null;
}

export interface KbDocumentVersionSummary {
  id: string;
  document_id: string;
  run_id: string | null;
  version_number: number;
  content_sha256: string;
  title: string;
  language: string;
  word_count: number;
  char_count: number;
  http_status: number;
  fetched_at: string;
  created_at: string;
}

export interface KbEmbedSummary {
  found: number;
  embedded: number;
  failed: number;
  has_more: boolean;
  errors?: Array<{ code: string; count: number }>;
}

export interface KbFailedDocumentSummary {
  id: string;
  source_id: string;
  source_name: string | null;
  path: string;
  url: string;
  status: DocumentStatus;
  last_http_status: number | null;
  last_fetched_at: string | null;
  last_run_id: string | null;
  updated_at: string;
}

export interface KbRunErrorRow {
  run_id: string;
  source_id: string;
  source_name: string | null;
  run_status: string;
  error: KbRunErrorEntry;
}

/* -------------------------------------------------------------------------- */
/* Payloads                                                                   */
/* -------------------------------------------------------------------------- */

export interface SourceFieldsPayload {
  name: string;
  attribution_name: string;
  attribution_text: string;
  terms_url: string;
  review_note: string;
}

export interface SourceUpdatePayload {
  source_id: string;
  expected_updated_at: string;
  name?: string;
  attribution_name?: string;
  attribution_text?: string;
  terms_url?: string;
  review_note?: string;
}

export interface PathUpdatePayload {
  path_id: string;
  expected_updated_at: string;
  path?: string;
  collection_permission_basis?: CollectionBasis;
  collection_permission_reference?: string;
  collection_permission_recorded_at?: string | null;
  ai_processing_permission_basis?: AiBasis;
  ai_processing_permission_reference?: string;
  ai_processing_permission_recorded_at?: string | null;
}

export interface VerifyEvidencePayload {
  path_id: string;
  expected_updated_at: string;
  check: EvidenceCheck;
  decision: EvidenceDecision;
  evidence_url?: string;
}

interface KbActionMap {
  'sources.list': { payload: Record<string, never>; result: { sources: KbSource[] } };
  'sources.create': { payload: SourceFieldsPayload; result: { source: KbSourceRow } };
  'sources.update': { payload: SourceUpdatePayload; result: { source: KbSourceRow } };
  'sources.set_status': {
    payload: { source_id: string; expected_updated_at: string; status: 'approved' | 'paused' };
    result: { source: KbSourceRow };
  };
  'sources.delete': {
    payload: { source_id: string; expected_updated_at: string };
    result: { deleted: true; id: string };
  };
  'paths.list': { payload: { source_id: string }; result: { paths: KbSourcePathRow[] } };
  'paths.create': { payload: { source_id: string; path: string }; result: { path: KbSourcePathRow } };
  'paths.update': { payload: PathUpdatePayload; result: { path: KbSourcePathRow } };
  'paths.verify_evidence': { payload: VerifyEvidencePayload; result: { path: KbSourcePathRow } };
  'paths.set_status': {
    payload: { path_id: string; expected_updated_at: string; status: PathStatus };
    result: { path: KbSourcePathRow };
  };
  'paths.delete': {
    payload: { path_id: string; expected_updated_at: string };
    result: { deleted: true; id: string };
  };
  'runs.list': {
    payload: { source_id?: string; limit?: number; offset?: number };
    result: { runs: KbRunSummary[] };
  };
  'runs.get': { payload: { run_id: string }; result: { run: KbRunDetail } };
  'runs.start_manual': {
    payload: { source_id: string; max_pages?: number; request_delay_ms?: number };
    result: { run: KbRunSummary };
  };
  'documents.list': {
    payload: { source_id?: string; status?: DocumentStatus; limit?: number; offset?: number };
    result: { documents: KbDocumentSummary[] };
  };
  'documents.list_versions': {
    payload: { document_id: string };
    result: { document: KbDocumentHeader; versions: KbDocumentVersionSummary[] };
  };
  'documents.embed_pending': {
    payload: { limit?: number };
    result: { embed: KbEmbedSummary };
  };
  'errors.list': {
    payload: { run_id?: string; source_id?: string; limit?: number };
    result: { run_errors: KbRunErrorRow[]; failed_documents: KbFailedDocumentSummary[] };
  };
}

export type KbAdminAction = keyof KbActionMap;

/* -------------------------------------------------------------------------- */
/* Results and errors                                                         */
/* -------------------------------------------------------------------------- */

export interface KbAdminFailure {
  ok: false;
  status: number | null;
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export type KbAdminResult<T> =
  | { ok: true; status: number; data: T }
  | KbAdminFailure;

function failure(
  status: number | null,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): KbAdminFailure {
  const out: KbAdminFailure = { ok: false, status, code, message };
  if (details !== undefined) out.details = details;
  return out;
}

/** True when the record changed on the server before this request ran. */
export function isConflictFailure(result: KbAdminFailure): boolean {
  return result.status === 409 && result.code === 'CONFLICT';
}

export function isWritesDisabledFailure(result: KbAdminFailure): boolean {
  return result.code === 'WRITES_DISABLED';
}

/** Turns an Edge Function failure into a clear message for administrators. */
export function kbErrorMessage(result: KbAdminFailure): string {
  if (result.code === 'WRITES_DISABLED') {
    return 'Write actions are disabled on the deployed kb-admin function. No change was made.';
  }
  if (result.code === 'INGEST_DISABLED') {
    return result.message || 'Ingestion is disabled. No run was started.';
  }
  if (isConflictFailure(result)) {
    return 'This record changed on the server before your request finished. Reload the latest data and try again.';
  }
  if (result.code === 'NO_SESSION') {
    return 'No active signed-in session. Sign in again and retry.';
  }
  if (result.code === 'NOT_CONFIGURED') {
    return result.message || 'Supabase is not configured for this build.';
  }
  if (result.code === 'NETWORK_ERROR') {
    return 'The kb-admin request did not reach the server. Check your connection and try again.';
  }
  if (result.code === 'INVALID_RESPONSE') {
    return 'The kb-admin function returned an unexpected response. No change was confirmed.';
  }
  if (result.message) return result.message;
  return `The request failed (${result.code}).`;
}

/* -------------------------------------------------------------------------- */
/* Transport                                                                  */
/* -------------------------------------------------------------------------- */

async function callKbAdmin<K extends KbAdminAction>(
  action: K,
  payload: KbActionMap[K]['payload'],
): Promise<KbAdminResult<KbActionMap[K]['result']>> {
  const client = getSupabaseClient();
  const config = getSupabasePublicConfig();
  if (!client || !config) {
    return failure(
      null,
      'NOT_CONFIGURED',
      supabaseConfigError ?? 'Supabase is not configured.',
    );
  }

  try {
    const { data, error } = await client.auth.getSession();
    const token = data.session?.access_token;
    if (error || !token) {
      return failure(null, 'NO_SESSION', 'No active signed-in session. Sign in again and retry.');
    }

    const response = await fetch(`${config.url}/functions/v1/kb-admin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: config.publishableKey,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, payload }),
    });

    const rawText = await response.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return failure(
        response.status,
        'INVALID_RESPONSE',
        'The function did not return the expected JSON envelope.',
      );
    }

    const record = parsed as Record<string, unknown>;
    if (record.ok === true) {
      const resultData = record.data;
      if (!resultData || typeof resultData !== 'object' || Array.isArray(resultData)) {
        return failure(
          response.status,
          'INVALID_RESPONSE',
          'The function response did not include the expected data object.',
        );
      }
      return {
        ok: true,
        status: response.status,
        data: resultData as KbActionMap[K]['result'],
      };
    }

    const errorRecord =
      record.error && typeof record.error === 'object' && !Array.isArray(record.error)
        ? (record.error as Record<string, unknown>)
        : null;
    const code = typeof errorRecord?.code === 'string' ? errorRecord.code : 'UNKNOWN_ERROR';
    const message =
      typeof errorRecord?.message === 'string' ? errorRecord.message.slice(0, 240) : '';
    const details =
      errorRecord?.details &&
      typeof errorRecord.details === 'object' &&
      !Array.isArray(errorRecord.details)
        ? (errorRecord.details as Record<string, unknown>)
        : undefined;
    return failure(response.status, code, message, details);
  } catch (error) {
    return failure(
      null,
      'NETWORK_ERROR',
      error instanceof Error ? error.message.slice(0, 240) : 'The request failed.',
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Typed operation helpers                                                    */
/* -------------------------------------------------------------------------- */

export function listSources() {
  return callKbAdmin('sources.list', {});
}

export function createSource(payload: SourceFieldsPayload) {
  return callKbAdmin('sources.create', payload);
}

export function updateSource(payload: SourceUpdatePayload) {
  return callKbAdmin('sources.update', payload);
}

export function setSourceStatus(
  sourceId: string,
  expectedUpdatedAt: string,
  status: 'approved' | 'paused',
) {
  return callKbAdmin('sources.set_status', {
    source_id: sourceId,
    expected_updated_at: expectedUpdatedAt,
    status,
  });
}

export function deleteSource(sourceId: string, expectedUpdatedAt: string) {
  return callKbAdmin('sources.delete', {
    source_id: sourceId,
    expected_updated_at: expectedUpdatedAt,
  });
}

export function listSourcePaths(sourceId: string) {
  return callKbAdmin('paths.list', { source_id: sourceId });
}

export function createPath(sourceId: string, path: string) {
  return callKbAdmin('paths.create', { source_id: sourceId, path });
}

export function updatePath(payload: PathUpdatePayload) {
  return callKbAdmin('paths.update', payload);
}

export function verifyPathEvidence(payload: VerifyEvidencePayload) {
  return callKbAdmin('paths.verify_evidence', payload);
}

export function setPathStatus(pathId: string, expectedUpdatedAt: string, status: PathStatus) {
  return callKbAdmin('paths.set_status', {
    path_id: pathId,
    expected_updated_at: expectedUpdatedAt,
    status,
  });
}

export function deletePath(pathId: string, expectedUpdatedAt: string) {
  return callKbAdmin('paths.delete', {
    path_id: pathId,
    expected_updated_at: expectedUpdatedAt,
  });
}

export function listRuns(options: { source_id?: string; limit?: number; offset?: number } = {}) {
  return callKbAdmin('runs.list', options);
}

export function getRun(runId: string) {
  return callKbAdmin('runs.get', { run_id: runId });
}

export function startManualRun(sourceId: string) {
  return callKbAdmin('runs.start_manual', { source_id: sourceId });
}

export function listDocuments(
  options: { source_id?: string; status?: DocumentStatus; limit?: number; offset?: number } = {},
) {
  return callKbAdmin('documents.list', options);
}

export function listDocumentVersions(documentId: string) {
  return callKbAdmin('documents.list_versions', { document_id: documentId });
}

export function embedPendingChunks(limit?: number) {
  return callKbAdmin('documents.embed_pending', limit === undefined ? {} : { limit });
}

export function listErrors(options: { run_id?: string; source_id?: string; limit?: number } = {}) {
  return callKbAdmin('errors.list', options);
}
