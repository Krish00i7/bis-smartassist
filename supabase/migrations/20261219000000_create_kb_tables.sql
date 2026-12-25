-- PROPOSED MIGRATION ONLY. NOT APPLIED.
-- ManakMitra Knowledge Base backend, milestone 1, revision 5.
--
-- Scope:
--   * Creates NEW kb_* objects only.
--   * Does NOT alter existing tables, auth schema, roles, triggers, or RLS policies.
--   * Does NOT enable pg_cron, pg_net, or pgvector.
--   * Does NOT create scheduled jobs or browser-accessible policies.
--
-- Pilot scope:
--   * Exact host only: https://www.bis.gov.in
--   * No other BIS host or subdomain, including standards.bis.gov.in.
--   * Only explicitly approved public HTML paths. No link discovery or recursion.
--   * HTML only. PDF collection stays disabled.
--   * Stored URLs have no query string and no fragment.
--   * New append-only kb_audit_log records verification and approval actions.
--
-- Security model:
--   * RLS is enabled on every new table.
--   * No RLS policies are created, so anon and authenticated have no access.
--   * Table privileges are revoked from PUBLIC, anon, authenticated, and service_role
--     before the limited grants below.
--   * Only service_role, used inside Supabase Edge Functions, can read or write.
--   * Admin checks happen in the Edge Function before any service_role query.
--
-- Transaction safety:
--   * The whole migration runs in one transaction. Any error rolls back all changes.
--   * Tables are new and empty, so plain CREATE INDEX is safe here.
--   * The helper function uses a unique name and plain CREATE FUNCTION.
--     It cannot overwrite an existing function.

begin;

-- Preflight guard: fail if any object name already exists.
do $$
begin
  if exists (
    select 1
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in (
        'kb_sources',
        'kb_source_paths',
        'kb_ingestion_runs',
        'kb_documents',
        'kb_document_versions',
        'kb_chunks',
        'kb_audit_log'
      )
  ) then
    raise exception 'Migration stopped: a kb_* table already exists in schema public.';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'kb_mm_touch_updated_at_v1'
  ) then
    raise exception 'Migration stopped: function public.kb_mm_touch_updated_at_v1 already exists.';
  end if;
end;
$$;

-- Trigger helper used only by the new kb_* tables. Unique name, plain CREATE.
create function public.kb_mm_touch_updated_at_v1()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

comment on function public.kb_mm_touch_updated_at_v1() is
  'Sets updated_at on new kb_* tables from migration 20261219000000. Internal trigger helper only.';

revoke all on function public.kb_mm_touch_updated_at_v1() from public, anon, authenticated;
grant execute on function public.kb_mm_touch_updated_at_v1() to service_role;

-- ---------------------------------------------------------------------------
-- 1. kb_sources: source records for one approved BIS HTML section.
--    Paths and their approval records live in kb_source_paths.
-- ---------------------------------------------------------------------------
create table public.kb_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  status text not null default 'draft',
  attribution_name text not null default '',
  attribution_text text not null default '',
  terms_url text not null default '',
  review_note text not null default '',
  include_pdf boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint kb_sources_name_length check (char_length(btrim(name)) between 2 and 80),
  constraint kb_sources_status_check check (status in ('draft', 'approved', 'paused')),
  -- Milestone 1 is HTML only. PDF collection needs a later approved migration.
  constraint kb_sources_pdf_disabled check (include_pdf = false),
  constraint kb_sources_text_lengths check (
    char_length(attribution_name) <= 120
    and char_length(attribution_text) <= 500
    and char_length(terms_url) <= 500
    and char_length(review_note) <= 1000
  ),
  constraint kb_sources_terms_url_shape check (
    terms_url = '' or terms_url ~ '^https://'
  ),
  -- An approved or paused source must carry attribution details.
  -- review_note is an internal note only. It is not permission evidence.
  constraint kb_sources_approval_details check (
    status = 'draft'
    or (
      char_length(btrim(attribution_name)) >= 2
      and char_length(btrim(attribution_text)) >= 10
      and terms_url ~ '^https://'
    )
  )
);

comment on table public.kb_sources is
  'BIS HTML source records for manual ingestion. Browser access denied by RLS and revoked grants.';
comment on column public.kb_sources.include_pdf is
  'Forced false in milestone 1. HTML only; no Indian Standards or PDF collection.';
comment on column public.kb_sources.review_note is
  'Internal review note only. It does not establish access, collection, or AI permission.';

create index kb_sources_status_idx on public.kb_sources (status);
create index kb_sources_created_at_idx on public.kb_sources (created_at desc);
create index kb_sources_created_by_idx on public.kb_sources (created_by);
create index kb_sources_updated_by_idx on public.kb_sources (updated_by);

create trigger kb_sources_set_updated_at
before update on public.kb_sources
for each row execute function public.kb_mm_touch_updated_at_v1();

-- ---------------------------------------------------------------------------
-- 2. kb_source_paths: exact canonical public HTML paths on www.bis.gov.in.
--    Each path records three separate approval checks:
--      a) public accessibility (no login, no paywall),
--      b) permission to collect the content,
--      c) permission to store and process the content for AI use.
--    A permission basis and reference string do not authorize ingestion alone.
--    Each check needs a human verifier (verified_by) and a verification time.
--    A path can be approved only when all three checks are verified.
--    The worker fetches only rows with status = 'approved'.
--    No links are followed. No other paths are discovered or fetched.
-- ---------------------------------------------------------------------------
create table public.kb_source_paths (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.kb_sources (id) on delete cascade,
  path text not null,
  status text not null default 'pending',

  -- a) Public accessibility.
  public_access_status text not null default 'not_checked',
  public_access_checked_at timestamptz,
  public_access_verified_by uuid references auth.users (id) on delete restrict,
  public_access_evidence_url text not null default '',

  -- b) Permission to collect.
  collection_permission_basis text not null default 'not_established',
  collection_permission_reference text not null default '',
  collection_permission_recorded_at timestamptz,
  collection_evidence_verified_by uuid references auth.users (id) on delete restrict,
  collection_evidence_verified_at timestamptz,

  -- c) Permission to store and process content for AI use.
  ai_processing_permission_basis text not null default 'not_established',
  ai_processing_permission_reference text not null default '',
  ai_processing_permission_recorded_at timestamptz,
  ai_evidence_verified_by uuid references auth.users (id) on delete restrict,
  ai_evidence_verified_at timestamptz,

  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint kb_source_paths_source_path_unique unique (source_id, path),
  -- Target for the composite foreign key from kb_documents.
  constraint kb_source_paths_id_source_path_unique unique (id, source_id, path),
  -- Canonical ASCII path only: one leading slash, no query, no fragment,
  -- no backslash, no percent encoding, no spaces, no control characters.
  -- The server decodes and canonicalizes input before it reaches this table.
  constraint kb_source_paths_path_canonical check (
    path ~ '^/[A-Za-z0-9._~/-]*$'
    and char_length(path) between 1 and 300
    and path !~ '(^|/)\.{1,2}(/|$)'
    and path !~ '//'
    and (path = '/' or right(path, 1) <> '/')
  ),
  constraint kb_source_paths_status_check check (
    status in ('pending', 'approved', 'rejected')
  ),
  constraint kb_source_paths_public_access_status_check check (
    public_access_status in ('not_checked', 'verified', 'blocked')
  ),
  constraint kb_source_paths_public_access_details check (
    (public_access_status = 'not_checked'
      and public_access_checked_at is null
      and public_access_verified_by is null
      and public_access_evidence_url = '')
    or (public_access_status = 'verified'
      and public_access_checked_at is not null
      and public_access_verified_by is not null
      and (public_access_evidence_url = '' or public_access_evidence_url ~ '^https://'))
    or public_access_status = 'blocked'
  ),
  constraint kb_source_paths_evidence_lengths check (
    char_length(public_access_evidence_url) <= 500
  ),
  constraint kb_source_paths_collection_basis_check check (
    collection_permission_basis in (
      'not_established', 'written_permission', 'terms_allow_collection', 'legal_advice'
    )
  ),
  constraint kb_source_paths_ai_basis_check check (
    ai_processing_permission_basis in (
      'not_established', 'written_permission', 'terms_allow_ai_processing', 'legal_advice'
    )
  ),
  constraint kb_source_paths_reference_lengths check (
    char_length(collection_permission_reference) <= 1000
    and char_length(ai_processing_permission_reference) <= 1000
  ),
  -- A basis needs a reference and a date. Human verification is recorded separately.
  constraint kb_source_paths_collection_details check (
    (collection_permission_basis = 'not_established'
      and collection_permission_reference = ''
      and collection_permission_recorded_at is null
      and collection_evidence_verified_by is null
      and collection_evidence_verified_at is null)
    or (collection_permission_basis <> 'not_established'
      and char_length(btrim(collection_permission_reference)) >= 10
      and collection_permission_recorded_at is not null
      and ((collection_evidence_verified_by is null and collection_evidence_verified_at is null)
        or (collection_evidence_verified_by is not null and collection_evidence_verified_at is not null)))
  ),
  constraint kb_source_paths_ai_details check (
    (ai_processing_permission_basis = 'not_established'
      and ai_processing_permission_reference = ''
      and ai_processing_permission_recorded_at is null
      and ai_evidence_verified_by is null
      and ai_evidence_verified_at is null)
    or (ai_processing_permission_basis <> 'not_established'
      and char_length(btrim(ai_processing_permission_reference)) >= 10
      and ai_processing_permission_recorded_at is not null
      and ((ai_evidence_verified_by is null and ai_evidence_verified_at is null)
        or (ai_evidence_verified_by is not null and ai_evidence_verified_at is not null)))
  ),
  -- An approved path must have all three checks complete and verified by a person.
  -- A reference string or review note cannot satisfy this rule.
  constraint kb_source_paths_approved_details check (
    status <> 'approved'
    or (
      public_access_status = 'verified'
      and public_access_checked_at is not null
      and public_access_verified_by is not null
      and collection_permission_basis <> 'not_established'
      and char_length(btrim(collection_permission_reference)) >= 10
      and collection_permission_recorded_at is not null
      and collection_evidence_verified_by is not null
      and collection_evidence_verified_at is not null
      and ai_processing_permission_basis <> 'not_established'
      and char_length(btrim(ai_processing_permission_reference)) >= 10
      and ai_processing_permission_recorded_at is not null
      and ai_evidence_verified_by is not null
      and ai_evidence_verified_at is not null
    )
  )
);

comment on table public.kb_source_paths is
  'Canonical approved paths on https://www.bis.gov.in. Stores separate access, collection, and AI permission checks with human verification.';
comment on column public.kb_source_paths.path is
  'Canonical decoded path on www.bis.gov.in. No percent encoding, query, fragment, or backslash.';
comment on column public.kb_source_paths.collection_permission_reference is
  'Who gave permission and the document or record reference. A reference or note alone is not permission.';
comment on column public.kb_source_paths.collection_evidence_verified_by is
  'Admin user id who reviewed the actual collection permission evidence. Set by the server only.';
comment on column public.kb_source_paths.ai_evidence_verified_by is
  'Admin user id who reviewed the actual AI storage and processing evidence. Set by the server only.';

create index kb_source_paths_source_status_idx
  on public.kb_source_paths (source_id, status);
create index kb_source_paths_created_by_idx on public.kb_source_paths (created_by);
create index kb_source_paths_updated_by_idx on public.kb_source_paths (updated_by);
create index kb_source_paths_collection_verifier_idx
  on public.kb_source_paths (collection_evidence_verified_by);
create index kb_source_paths_ai_verifier_idx
  on public.kb_source_paths (ai_evidence_verified_by);
create index kb_source_paths_public_access_verifier_idx
  on public.kb_source_paths (public_access_verified_by);

create trigger kb_source_paths_set_updated_at
before update on public.kb_source_paths
for each row execute function public.kb_mm_touch_updated_at_v1();

-- ---------------------------------------------------------------------------
-- 3. kb_ingestion_runs: manual ingestion run history and error summary.
-- ---------------------------------------------------------------------------
create table public.kb_ingestion_runs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.kb_sources (id) on delete restrict,
  trigger_type text not null default 'manual',
  status text not null default 'queued',
  requested_by uuid references auth.users (id) on delete set null,
  max_pages integer not null,
  request_delay_ms integer not null,
  pages_attempted integer not null default 0,
  pages_succeeded integer not null default 0,
  pages_failed integer not null default 0,
  pages_skipped integer not null default 0,
  documents_created integer not null default 0,
  documents_updated integer not null default 0,
  documents_unchanged integer not null default 0,
  chunks_created integer not null default 0,
  errors jsonb not null default '[]'::jsonb,
  error_message text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Only manual runs exist in milestone 1. Scheduled runs need a later approval.
  constraint kb_ingestion_runs_trigger_type_check check (trigger_type = 'manual'),
  constraint kb_ingestion_runs_status_check check (
    status in ('queued', 'running', 'succeeded', 'partial', 'failed', 'cancelled')
  ),
  constraint kb_ingestion_runs_max_pages_check check (max_pages between 1 and 200),
  constraint kb_ingestion_runs_delay_check check (request_delay_ms between 500 and 10000),
  constraint kb_ingestion_runs_counts_non_negative check (
    pages_attempted >= 0
    and pages_succeeded >= 0
    and pages_failed >= 0
    and pages_skipped >= 0
    and documents_created >= 0
    and documents_updated >= 0
    and documents_unchanged >= 0
    and chunks_created >= 0
  ),
  constraint kb_ingestion_runs_errors_array check (
    jsonb_typeof(errors) = 'array' and jsonb_array_length(errors) <= 100
  ),
  constraint kb_ingestion_runs_error_message_length check (
    error_message is null or char_length(error_message) <= 1000
  ),
  constraint kb_ingestion_runs_time_order check (
    finished_at is null or started_at is null or finished_at >= started_at
  )
);

comment on table public.kb_ingestion_runs is
  'Manual ingestion run records. Errors are a capped JSON array of safe error objects (max 100).';

-- One active run in total. The pilot allows one queued or running run at a time
-- so request rates stay polite on www.bis.gov.in across all sources.
create unique index kb_ingestion_runs_one_active_idx
  on public.kb_ingestion_runs (trigger_type)
  where status in ('queued', 'running');

create index kb_ingestion_runs_source_created_idx
  on public.kb_ingestion_runs (source_id, created_at desc);
create index kb_ingestion_runs_created_at_idx
  on public.kb_ingestion_runs (created_at desc);
create index kb_ingestion_runs_requested_by_idx
  on public.kb_ingestion_runs (requested_by);

create trigger kb_ingestion_runs_set_updated_at
before update on public.kb_ingestion_runs
for each row execute function public.kb_mm_touch_updated_at_v1();

-- ---------------------------------------------------------------------------
-- 4. kb_documents: one row per approved HTML page URL in a source.
--    URL is exactly https://www.bis.gov.in + the stored canonical path.
--    No query string and no fragment are allowed.
--    Composite foreign key guarantees path_id belongs to the same source.
-- ---------------------------------------------------------------------------
create table public.kb_documents (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.kb_sources (id) on delete restrict,
  path_id uuid not null,
  path text not null,
  url text not null,
  title text not null default '',
  content_type text not null default 'text/html',
  status text not null default 'discovered',
  last_http_status integer,
  first_seen_run_id uuid references public.kb_ingestion_runs (id) on delete set null,
  last_run_id uuid references public.kb_ingestion_runs (id) on delete set null,
  first_seen_at timestamptz not null default now(),
  last_fetched_at timestamptz,
  last_success_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Composite key keeps document source_id, path_id, and path in one source row.
  constraint kb_documents_path_same_source_fk
    foreign key (path_id, source_id, path)
    references public.kb_source_paths (id, source_id, path)
    on delete restrict,

  constraint kb_documents_source_url_unique unique (source_id, url),
  constraint kb_documents_path_canonical check (
    path ~ '^/[A-Za-z0-9._~/-]*$'
    and char_length(path) between 1 and 300
    and path !~ '(^|/)\.{1,2}(/|$)'
    and path !~ '//'
    and (path = '/' or right(path, 1) <> '/')
  ),
  -- URL must be exactly the fixed host plus the canonical path.
  constraint kb_documents_url_matches_path check (
    url = 'https://www.bis.gov.in' || path
  ),
  -- Exact host www.bis.gov.in only. No other host or subdomain.
  -- No query string and no fragment are allowed at all.
  constraint kb_documents_url_shape check (
    url ~ '^https://www\.bis\.gov\.in(/[A-Za-z0-9._~/-]*)?$'
    and position('?' in url) = 0
    and position('#' in url) = 0
    and position(chr(92) in url) = 0
    and position('%' in url) = 0
    and char_length(url) <= 2000
  ),
  constraint kb_documents_content_type_check check (
    content_type in ('text/html', 'application/xhtml+xml')
  ),
  constraint kb_documents_status_check check (
    status in ('discovered', 'fetched', 'unchanged', 'failed', 'skipped', 'blocked')
  ),
  constraint kb_documents_http_status_check check (
    last_http_status is null or last_http_status between 100 and 599
  )
);

comment on table public.kb_documents is
  'Approved public HTML pages on www.bis.gov.in. URL has no query or fragment. Text lives in kb_document_versions.';
comment on column public.kb_documents.url is
  'Always https://www.bis.gov.in plus the canonical path. No query string, no fragment, no percent encoding.';

create index kb_documents_source_status_idx on public.kb_documents (source_id, status);
create index kb_documents_path_source_path_idx
  on public.kb_documents (path_id, source_id, path);
create index kb_documents_last_run_idx on public.kb_documents (last_run_id);
create index kb_documents_first_seen_run_idx on public.kb_documents (first_seen_run_id);

create trigger kb_documents_set_updated_at
before update on public.kb_documents
for each row execute function public.kb_mm_touch_updated_at_v1();

-- ---------------------------------------------------------------------------
-- 5. kb_document_versions: immutable cleaned-text snapshots.
-- ---------------------------------------------------------------------------
create table public.kb_document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.kb_documents (id) on delete cascade,
  run_id uuid references public.kb_ingestion_runs (id) on delete set null,
  version_number integer not null,
  content_sha256 text not null,
  content_text text not null,
  title text not null default '',
  language text not null default 'en',
  word_count integer not null default 0,
  char_count integer not null default 0,
  http_status integer not null,
  fetched_at timestamptz not null default now(),
  created_at timestamptz not null default now(),

  constraint kb_document_versions_document_version_unique unique (document_id, version_number),
  constraint kb_document_versions_version_positive check (version_number >= 1),
  constraint kb_document_versions_sha256_shape check (content_sha256 ~ '^[0-9a-f]{64}$'),
  constraint kb_document_versions_text_length check (
    char_length(content_text) between 1 and 1000000
  ),
  constraint kb_document_versions_counts_check check (word_count >= 0 and char_count >= 0),
  constraint kb_document_versions_http_status_check check (http_status between 100 and 599)
);

comment on table public.kb_document_versions is
  'Immutable cleaned-text snapshots. Raw HTML is not stored in milestone 1.';

create index kb_document_versions_document_latest_idx
  on public.kb_document_versions (document_id, version_number desc);
create index kb_document_versions_document_sha_idx
  on public.kb_document_versions (document_id, content_sha256);
create index kb_document_versions_run_idx on public.kb_document_versions (run_id);

-- ---------------------------------------------------------------------------
-- 6. kb_chunks: deterministic text chunks for future retrieval and RAG.
-- ---------------------------------------------------------------------------
create table public.kb_chunks (
  id uuid primary key default gen_random_uuid(),
  document_version_id uuid not null references public.kb_document_versions (id) on delete cascade,
  chunk_index integer not null,
  content text not null,
  content_sha256 text not null,
  heading_path text not null default '',
  char_count integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),

  constraint kb_chunks_version_index_unique unique (document_version_id, chunk_index),
  constraint kb_chunks_index_non_negative check (chunk_index >= 0),
  constraint kb_chunks_sha256_shape check (content_sha256 ~ '^[0-9a-f]{64}$'),
  constraint kb_chunks_text_length check (char_length(content) between 1 and 20000),
  constraint kb_chunks_char_count_non_negative check (char_count >= 0),
  constraint kb_chunks_metadata_object check (jsonb_typeof(metadata) = 'object')
);

comment on table public.kb_chunks is
  'Text chunks for future search and embeddings. No embedding column in milestone 1.';

create index kb_chunks_content_sha_idx on public.kb_chunks (content_sha256);

-- ---------------------------------------------------------------------------
-- 7. kb_audit_log: append-only record of verification and approval actions.
--    No UPDATE or DELETE is granted, so rows cannot be changed or removed.
-- ---------------------------------------------------------------------------
create table public.kb_audit_log (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  -- Actor identity is snapshotted at write time. There is no foreign key to
  -- auth.users, so deleting an auth user never changes or removes an audit row.
  actor_user_id uuid,
  actor_email text not null default '',
  action text not null,
  target_type text not null,
  target_id uuid,
  details jsonb not null default '{}'::jsonb,

  constraint kb_audit_log_action_check check (
    char_length(btrim(action)) between 3 and 80
  ),
  constraint kb_audit_log_target_type_check check (
    char_length(btrim(target_type)) between 3 and 80
  ),
  constraint kb_audit_log_details_object check (jsonb_typeof(details) = 'object'),
  constraint kb_audit_log_actor_email_length check (char_length(actor_email) <= 320)
);

comment on table public.kb_audit_log is
  'Append-only audit record of kb-admin verification and approval actions. No update or delete rights are granted.';
comment on column public.kb_audit_log.actor_user_id is
  'Admin user who performed the action. Set by the server from the validated token. No foreign key, so the row is immutable.';
comment on column public.kb_audit_log.actor_email is
  'Snapshot of the admin email at write time. No foreign key. Used when the auth user is later deleted.';
comment on column public.kb_audit_log.details is
  'Safe action details only. No secrets, tokens, or raw evidence content.';

create index kb_audit_log_occurred_at_idx
  on public.kb_audit_log (occurred_at desc);
create index kb_audit_log_actor_idx
  on public.kb_audit_log (actor_user_id, occurred_at desc);
create index kb_audit_log_target_idx
  on public.kb_audit_log (target_type, target_id);

-- ---------------------------------------------------------------------------
-- 8. Row Level Security and privileges (default deny for browser roles).
-- ---------------------------------------------------------------------------
alter table public.kb_sources enable row level security;
alter table public.kb_source_paths enable row level security;
alter table public.kb_ingestion_runs enable row level security;
alter table public.kb_documents enable row level security;
alter table public.kb_document_versions enable row level security;
alter table public.kb_chunks enable row level security;
alter table public.kb_audit_log enable row level security;

-- No RLS policies are created on purpose. Edge Functions verify the admin
-- role and use service_role for all reads and writes.

revoke all on table
  public.kb_sources,
  public.kb_source_paths,
  public.kb_ingestion_runs,
  public.kb_documents,
  public.kb_document_versions,
  public.kb_chunks,
  public.kb_audit_log
from public, anon, authenticated;

-- Clear any default or pre-existing privileges for service_role on all seven
-- new tables before granting the intended rights below.
revoke all on table
  public.kb_sources,
  public.kb_source_paths,
  public.kb_ingestion_runs,
  public.kb_documents,
  public.kb_document_versions,
  public.kb_chunks,
  public.kb_audit_log
from service_role;

-- service_role gets only the DML rights the functions need. No TRUNCATE,
-- REFERENCES, or TRIGGER rights.
grant select, insert, update, delete on table
  public.kb_sources,
  public.kb_source_paths,
  public.kb_ingestion_runs,
  public.kb_documents,
  public.kb_document_versions,
  public.kb_chunks
to service_role;

-- kb_audit_log is append-only: insert and select only. No update or delete.
grant select, insert on table public.kb_audit_log to service_role;

commit;
