-- ROLLBACK ONLY for supabase/migrations/20261221000000_kb_admin_atomic_rpc.sql.
-- Run only after the kb-admin Edge Function no longer calls these RPCs and the
-- later migrations that depend on the helper functions are rolled back.
--
-- Drops exactly the 9 public RPC functions and the 3 private helper functions
-- added by that migration. Uses plain DROP without CASCADE or IF EXISTS, so a
-- missing or renamed function stops the run.
--
-- Tables, rows, triggers, RLS policies, roles, authentication, and table grants
-- are not touched.

begin;

drop function public.kb_admin_path_delete_v1(uuid, uuid, timestamptz);
drop function public.kb_admin_path_set_status_v1(uuid, uuid, timestamptz, text);
drop function public.kb_admin_path_verify_evidence_v1(uuid, uuid, timestamptz, text, text, text);
drop function public.kb_admin_path_update_v1(uuid, uuid, timestamptz, jsonb);
drop function public.kb_admin_path_create_v1(uuid, uuid, text);
drop function public.kb_admin_source_delete_v1(uuid, uuid, timestamptz);
drop function public.kb_admin_source_set_status_v1(uuid, uuid, timestamptz, text);
drop function public.kb_admin_source_update_v1(uuid, uuid, timestamptz, jsonb);
drop function public.kb_admin_source_create_v1(uuid, text, text, text, text, text);

drop function public.kb_admin_path_approval_issues_v1(public.kb_source_paths);
drop function public.kb_admin_source_has_approved_path_v1(uuid, uuid);
drop function public.kb_admin_assert_actor_v1(uuid);

commit;
