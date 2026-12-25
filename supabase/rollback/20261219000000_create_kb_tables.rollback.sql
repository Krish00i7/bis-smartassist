-- ROLLBACK ONLY. Separate from the migration. Run only after Edge Functions are undeployed
-- and only with explicit approval. Drops exactly the seven new tables and the new helper
-- function. No CASCADE and no IF EXISTS, so a missing or renamed object stops the run.
--
-- Existing tables, auth, roles, and RLS policies are not touched.

begin;

drop table public.kb_chunks;
drop table public.kb_document_versions;
drop table public.kb_documents;
drop table public.kb_ingestion_runs;
drop table public.kb_source_paths;
drop table public.kb_sources;
drop table public.kb_audit_log;
drop function public.kb_mm_touch_updated_at_v1();

commit;
