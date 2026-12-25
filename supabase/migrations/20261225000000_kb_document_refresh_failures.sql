-- ManakMitra Milestone 8.6: distinguish refresh failures from unavailable content.
-- A failed refresh of a document that already has a stored version must keep the
-- last successful version and its content status. The failure is recorded in
-- separate columns and in the ingestion run errors.
-- Also adds optional path targeting for controlled manual ingestion batches.

begin;

alter table public.kb_documents
  add column if not exists last_refresh_failed_at timestamptz,
  add column if not exists last_refresh_error_code text;

alter table public.kb_documents
  drop constraint if exists kb_documents_last_refresh_error_code_check;

alter table public.kb_documents
  add constraint kb_documents_last_refresh_error_code_check check (
    last_refresh_error_code is null
    or (
      char_length(btrim(last_refresh_error_code)) between 2 and 80
      and last_refresh_error_code = upper(btrim(last_refresh_error_code))
    )
  );

comment on column public.kb_documents.last_refresh_failed_at is
  'When the most recent refresh attempt failed while an earlier stored version was kept.';
comment on column public.kb_documents.last_refresh_error_code is
  'Safe error code from the most recent refresh failure (for example REQUEST_TIMEOUT). Cleared on the next successful refresh.';
comment on column public.kb_documents.status is
  'Content state. failed means no stored version is available. A stored version whose later refresh failed keeps fetched or unchanged and records last_refresh_failed_at.';

alter table public.kb_ingestion_runs
  add column if not exists target_path_ids uuid[];

comment on column public.kb_ingestion_runs.target_path_ids is
  'Optional list of approved source path ids for a controlled manual batch. Null means all eligible approved paths.';

commit;
