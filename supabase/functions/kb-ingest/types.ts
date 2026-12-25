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

export interface KbSourceRow {
  id: string;
  name: string;
  status: SourceStatus;
  include_pdf: boolean;
  attribution_name: string;
  attribution_text: string;
  terms_url: string;
  review_note: string;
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
  created_at: string;
  updated_at: string;
}

export interface KbIngestionRunRow {
  id: string;
  source_id: string;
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
  target_path_ids?: string[] | null;
  errors: unknown;
  error_message: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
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
  last_refresh_failed_at: string | null;
  last_refresh_error_code: string | null;
  created_at: string;
  updated_at: string;
}

export interface KbVersionHead {
  id: string;
  version_number: number;
  content_sha256: string;
}

export interface RunUpdatePatch {
  status?: string;
  pages_attempted?: number;
  pages_succeeded?: number;
  pages_failed?: number;
  pages_skipped?: number;
  documents_created?: number;
  documents_updated?: number;
  documents_unchanged?: number;
  chunks_created?: number;
  errors?: JsonObject[];
  error_message?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface DocumentInsert {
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
}

export interface DocumentPatch {
  title?: string;
  content_type?: string;
  status?: string;
  last_http_status?: number | null;
  last_run_id?: string | null;
  last_fetched_at?: string | null;
  last_success_at?: string | null;
  last_refresh_failed_at?: string | null;
  last_refresh_error_code?: string | null;
}

export interface VersionInsert {
  document_id: string;
  run_id: string;
  version_number: number;
  content_sha256: string;
  content_text: string;
  title: string;
  language: string;
  word_count: number;
  char_count: number;
  http_status: number;
  fetched_at: string;
}

export interface ChunkInsert {
  document_version_id: string;
  chunk_index: number;
  content: string;
  content_sha256: string;
  heading_path: string;
  char_count: number;
  metadata: JsonObject;
}

export interface KbIngestStore {
  getRun(id: string): Promise<KbIngestionRunRow | null>;
  claimRun(id: string, startedAt: string): Promise<KbIngestionRunRow | null>;
  updateRun(id: string, patch: RunUpdatePatch): Promise<void>;
  getSource(id: string): Promise<KbSourceRow | null>;
  listPathsBySource(sourceId: string): Promise<KbSourcePathRow[]>;
  getDocumentByUrl(sourceId: string, url: string): Promise<KbDocumentRow | null>;
  insertDocument(input: DocumentInsert): Promise<KbDocumentRow>;
  updateDocument(id: string, patch: DocumentPatch): Promise<void>;
  getLatestVersion(documentId: string): Promise<KbVersionHead | null>;
  insertVersion(input: VersionInsert): Promise<string>;
  insertChunks(versionId: string, chunks: Omit<ChunkInsert, 'document_version_id'>[]): Promise<void>;
  deleteVersion(versionId: string): Promise<void>;
}

export interface KbIngestConfig {
  userAgent: string;
  maxHtmlBytes: number;
  timeBudgetMs: number;
  requestTimeoutMs: number;
  now: () => Date;
}

export type ResolveHost = (host: string) => Promise<string[]>;

export interface PinnedFetchRequest {
  address: string;
  hostname: string;
  path: string;
  headers: Record<string, string>;
  timeoutMs: number;
  maxBytes: number;
}

export interface PinnedFetchResponse {
  status: number;
  headers: Record<string, string>;
  body: Uint8Array;
}

export type PinnedFetch = (request: PinnedFetchRequest) => Promise<PinnedFetchResponse>;

export type SleepFn = (ms: number) => Promise<void>;

export type ScheduleFn = (task: () => Promise<void>) => void;

export type LogError = (event: JsonObject) => void;

export interface KbIngestDeps {
  store: KbIngestStore;
  workerSecret: string;
  ingestEnabled: boolean;
  config: KbIngestConfig;
  resolveHost: ResolveHost;
  pinnedFetch: PinnedFetch;
  sleep: SleepFn;
  schedule: ScheduleFn;
  logError: LogError;
}
