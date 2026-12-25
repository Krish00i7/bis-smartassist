export type JsonObject = Record<string, unknown>;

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

export interface ProfileRoleRow {
  role: unknown;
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

export type SourcePatchFields = Partial<
  Pick<
    KbSourceRow,
    'name' | 'attribution_name' | 'attribution_text' | 'terms_url' | 'review_note'
  >
>;

export type PathPatchFields = Partial<
  Pick<
    KbSourcePathRow,
    | 'path'
    | 'collection_permission_basis'
    | 'collection_permission_reference'
    | 'collection_permission_recorded_at'
    | 'ai_processing_permission_basis'
    | 'ai_processing_permission_reference'
    | 'ai_processing_permission_recorded_at'
  >
>;

export type WriteOutcomeStatus =
  | 'created'
  | 'updated'
  | 'unchanged'
  | 'deleted'
  | 'not_found'
  | 'conflict'
  | 'rejected'
  | 'in_use';

export interface RpcWriteOutcome<Row> {
  outcome: WriteOutcomeStatus;
  row?: Row;
  reason?: string;
  reason_codes?: string[];
  current_updated_at?: string;
  runs?: number;
  documents?: number;
  id?: string;
  cascaded_paths?: number;
  audit_id?: string;
}

export interface SourceCreateRpcInput {
  actorId: string;
  name: string;
  attribution_name: string;
  attribution_text: string;
  terms_url: string;
  review_note: string;
}

export interface SourceUpdateRpcInput {
  actorId: string;
  sourceId: string;
  expectedUpdatedAt: string;
  patch: SourcePatchFields;
}

export interface SourceSetStatusRpcInput {
  actorId: string;
  sourceId: string;
  expectedUpdatedAt: string;
  toStatus: 'approved' | 'paused';
}

export interface SourceDeleteRpcInput {
  actorId: string;
  sourceId: string;
  expectedUpdatedAt: string;
}

export interface PathCreateRpcInput {
  actorId: string;
  sourceId: string;
  path: string;
}

export interface PathUpdateRpcInput {
  actorId: string;
  pathId: string;
  expectedUpdatedAt: string;
  patch: PathPatchFields;
}

export interface PathVerifyEvidenceRpcInput {
  actorId: string;
  pathId: string;
  expectedUpdatedAt: string;
  check: 'public_access' | 'collection' | 'ai_processing';
  decision: 'verified' | 'blocked' | 'unverified';
  evidenceUrl: string | null;
}

export interface PathSetStatusRpcInput {
  actorId: string;
  pathId: string;
  expectedUpdatedAt: string;
  toStatus: 'approved' | 'rejected' | 'pending';
}

export interface PathDeleteRpcInput {
  actorId: string;
  pathId: string;
  expectedUpdatedAt: string;
}

export interface AuditInsert {
  actor_user_id: string;
  action: string;
  target_type: string;
  target_id: string | null;
  details: JsonObject;
}

export interface KbIngestionRunRow {
  id: string;
  source_id: string;
  trigger_type: string;
  status: string;
  requested_by: string | null;
  max_pages: number;
  request_delay_ms: number;
  target_path_ids?: string[] | null;
  pages_attempted: number;
  pages_succeeded: number;
  pages_failed: number;
  pages_skipped: number;
  documents_created: number;
  documents_updated: number;
  documents_unchanged: number;
  chunks_created: number;
  errors: unknown;
  error_message: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface KbRunWithSource extends KbIngestionRunRow {
  source_name: string | null;
}

export interface KbDocumentRow {
  id: string;
  source_id: string;
  path_id: string;
  path: string;
  url: string;
  title: string;
  content_type: string;
  status: string;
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
}

export interface LatestDocumentVersion {
  id: string;
  version_number: number;
  created_at: string;
  content_sha256: string;
  chunk_count: number;
}

export interface KbDocumentSummary extends KbDocumentRow {
  source_name: string | null;
  latest_version: LatestDocumentVersion | null;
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

export interface KbFailedDocumentSummary {
  id: string;
  source_id: string;
  source_name: string | null;
  path: string;
  url: string;
  status: string;
  last_http_status: number | null;
  last_fetched_at: string | null;
  last_run_id: string | null;
  updated_at: string;
}

export interface PathStatusCountRow {
  source_id: string;
  status: PathStatus;
}

export interface KbRunCreateInput {
  sourceId: string;
  requestedBy: string;
  maxPages: number;
  requestDelayMs: number;
  targetPathIds?: string[] | null;
}

export interface KbRunDispatchResult {
  ok: boolean;
  code?: string;
}

export interface KbEmbedDispatchResult {
  ok: boolean;
  code?: string;
  data?: JsonObject;
}

export interface RunFailureUpdate {
  runId: string;
  finishedAt: string;
  errorMessage: string;
  errorEntry: JsonObject;
}

export interface ListRunsOptions {
  sourceId?: string;
  limit: number;
  offset: number;
}

export interface ListDocumentsOptions {
  sourceId?: string;
  status?: string;
  limit: number;
  offset: number;
}

export interface ListErrorRunsOptions {
  runId?: string;
  sourceId?: string;
  scanLimit: number;
}

export interface ListFailedDocumentsOptions {
  runId?: string;
  sourceId?: string;
  limit: number;
}

export interface KbStore {
  getProfileRole(userId: string): Promise<ProfileRoleRow | null>;

  listSources(): Promise<KbSourceRow[]>;
  getSource(id: string): Promise<KbSourceRow | null>;
  createSource(input: SourceCreateRpcInput): Promise<RpcWriteOutcome<KbSourceRow>>;
  updateSource(input: SourceUpdateRpcInput): Promise<RpcWriteOutcome<KbSourceRow>>;
  setSourceStatus(input: SourceSetStatusRpcInput): Promise<RpcWriteOutcome<KbSourceRow>>;
  deleteSource(input: SourceDeleteRpcInput): Promise<RpcWriteOutcome<KbSourceRow>>;

  listPathsBySource(sourceId: string): Promise<KbSourcePathRow[]>;
  listPathStatusRows(): Promise<PathStatusCountRow[]>;
  getPath(id: string): Promise<KbSourcePathRow | null>;
  createPath(input: PathCreateRpcInput): Promise<RpcWriteOutcome<KbSourcePathRow>>;
  updatePath(input: PathUpdateRpcInput): Promise<RpcWriteOutcome<KbSourcePathRow>>;
  verifyPathEvidence(input: PathVerifyEvidenceRpcInput): Promise<RpcWriteOutcome<KbSourcePathRow>>;
  setPathStatus(input: PathSetStatusRpcInput): Promise<RpcWriteOutcome<KbSourcePathRow>>;
  deletePath(input: PathDeleteRpcInput): Promise<RpcWriteOutcome<KbSourcePathRow>>;

  insertAudit(entry: AuditInsert): Promise<void>;

  insertQueuedRun(input: KbRunCreateInput): Promise<KbIngestionRunRow>;
  hasActiveRun(): Promise<boolean>;
  markRunDispatchFailed(input: RunFailureUpdate): Promise<void>;

  listRuns(options: ListRunsOptions): Promise<KbRunWithSource[]>;
  getRun(id: string): Promise<KbRunWithSource | null>;
  listErrorRuns(options: ListErrorRunsOptions): Promise<KbRunWithSource[]>;
  listDocuments(options: ListDocumentsOptions): Promise<KbDocumentSummary[]>;
  getDocument(id: string): Promise<KbDocumentRow | null>;
  listDocumentVersions(documentId: string): Promise<KbDocumentVersionSummary[]>;
  listFailedDocuments(options: ListFailedDocumentsOptions): Promise<KbFailedDocumentSummary[]>;
}

export type LogError = (event: JsonObject) => void;

export interface KbAdminDeps {
  store: KbStore;
  allowedOrigins: string[];
  writesEnabled?: boolean;
  ingestEnabled?: boolean;
  verifyAccessToken: (token: string) => Promise<{ userId: string } | null>;
  dispatchIngest?: (runId: string) => Promise<KbRunDispatchResult>;
  dispatchEmbed?: (limit?: number) => Promise<KbEmbedDispatchResult>;
  now: () => Date;
  logError: LogError;
}
