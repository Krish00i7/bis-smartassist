-- ManakMitra Milestone 2C: atomic kb-admin writes and audit rows.
-- Required by kb-admin and by later migrations that call the admin helpers.
--
-- Scope:
--   * Adds 9 public RPC functions that cover every kb-admin source and path
--     write: create, update, verify evidence, status change, and delete.
--   * Adds 3 private helper functions used only by those RPCs.
--   * Does NOT alter tables, columns, constraints, triggers, RLS policies,
--     authentication, profiles, or table grants.
--   * Does NOT enable write operations in the deployed kb-admin function.
--
-- Security model:
--   * All functions use SECURITY INVOKER with search_path = '' and fully
--     qualified object names. Existing service_role table privileges and RLS
--     behavior are sufficient, so no privilege escalation is added.
--   * EXECUTE is revoked from PUBLIC, anon, and authenticated. Only
--     service_role can execute the functions from the server-side function.
--   * The Edge Function still checks the user token and admin role first.
--     Each RPC also checks that p_actor currently has an admin profile.
--   * kb_* tables keep RLS enabled with zero policies, and browser roles keep
--     no table privileges.
--
-- Atomicity and concurrency:
--   * Each RPC changes one target row, writes its accepted audit row or rows,
--     and returns the result in one transaction. An audit failure rolls back
--     the state change.
--   * All update, verify, status, and delete RPCs reject a null
--     expected_updated_at and compare it with IS DISTINCT FROM.
--   * Lock order is always source row first, then path row. Source create and
--     path create lock the source row before inserting. This serializes
--     cross-row source and path approval changes.
--   * Audit details are built inside each RPC from fixed keys, known enum
--     values, booleans, counts, and predefined field names. Callers cannot
--     pass audit detail values.
--
-- Rollback:
--   Run supabase/rollback/20261221000000_kb_admin_atomic_rpc.rollback.sql.
--   It drops only the 12 functions added here.

begin;

do $$
begin
  if exists (
    select 1
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'kb_admin_assert_actor_v1',
        'kb_admin_source_has_approved_path_v1',
        'kb_admin_path_approval_issues_v1',
        'kb_admin_source_create_v1',
        'kb_admin_source_update_v1',
        'kb_admin_source_set_status_v1',
        'kb_admin_source_delete_v1',
        'kb_admin_path_create_v1',
        'kb_admin_path_update_v1',
        'kb_admin_path_verify_evidence_v1',
        'kb_admin_path_set_status_v1',
        'kb_admin_path_delete_v1'
      )
  ) then
    raise exception 'Migration stopped: a kb_admin_* function already exists.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Private helpers
-- ---------------------------------------------------------------------------

-- Confirms that the actor still has an admin profile at call time.
create function public.kb_admin_assert_actor_v1(p_actor uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_actor is null then
    raise exception 'Actor is required.' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.profiles p
    where p.id = p_actor
      and p.role is not null
      and lower(btrim(p.role)) = 'admin'
  ) then
    raise exception 'Actor is not an admin profile.' using errcode = '42501';
  end if;
end;
$$;

comment on function public.kb_admin_assert_actor_v1(uuid) is
  'Private kb-admin helper: reject a null actor or an actor without a current admin profile.';

revoke all on function public.kb_admin_assert_actor_v1(uuid)
  from public, anon, authenticated;
grant execute on function public.kb_admin_assert_actor_v1(uuid)
  to service_role;

-- Returns true when the source has at least one fully verified approved path.
-- p_exclude_path_id lets a path mutation check the remaining paths.
create function public.kb_admin_source_has_approved_path_v1(
  p_source_id uuid,
  p_exclude_path_id uuid default null
)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.kb_source_paths p
    where p.source_id = p_source_id
      and (p_exclude_path_id is null or p.id <> p_exclude_path_id)
      and p.status = 'approved'
      and p.public_access_status = 'verified'
      and p.public_access_checked_at is not null
      and p.public_access_verified_by is not null
      and p.collection_permission_basis <> 'not_established'
      and char_length(btrim(p.collection_permission_reference)) >= 10
      and p.collection_permission_recorded_at is not null
      and p.collection_evidence_verified_by is not null
      and p.collection_evidence_verified_at is not null
      and p.ai_processing_permission_basis <> 'not_established'
      and char_length(btrim(p.ai_processing_permission_reference)) >= 10
      and p.ai_processing_permission_recorded_at is not null
      and p.ai_evidence_verified_by is not null
      and p.ai_evidence_verified_at is not null
  );
$$;

comment on function public.kb_admin_source_has_approved_path_v1(uuid, uuid) is
  'Private kb-admin helper: check for a fully verified approved path on a source.';

revoke all on function public.kb_admin_source_has_approved_path_v1(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.kb_admin_source_has_approved_path_v1(uuid, uuid)
  to service_role;

-- Returns fixed reason codes for incomplete path approval checks.
create function public.kb_admin_path_approval_issues_v1(p_path public.kb_source_paths)
returns text[]
language sql
immutable
security invoker
set search_path = ''
as $$
  select array_remove(
    array[
      case
        when not (
          p_path.public_access_status = 'verified'
          and p_path.public_access_checked_at is not null
          and p_path.public_access_verified_by is not null
        ) then 'PUBLIC_ACCESS_NOT_VERIFIED'::text
      end,
      case
        when not (
          p_path.collection_permission_basis <> 'not_established'
          and char_length(btrim(p_path.collection_permission_reference)) >= 10
          and p_path.collection_permission_recorded_at is not null
        ) then 'COLLECTION_PERMISSION_EVIDENCE_INCOMPLETE'::text
        when p_path.collection_evidence_verified_by is null
          or p_path.collection_evidence_verified_at is null
          then 'COLLECTION_PERMISSION_NOT_VERIFIED'::text
      end,
      case
        when not (
          p_path.ai_processing_permission_basis <> 'not_established'
          and char_length(btrim(p_path.ai_processing_permission_reference)) >= 10
          and p_path.ai_processing_permission_recorded_at is not null
        ) then 'AI_PROCESSING_PERMISSION_EVIDENCE_INCOMPLETE'::text
        when p_path.ai_evidence_verified_by is null
          or p_path.ai_evidence_verified_at is null
          then 'AI_PROCESSING_PERMISSION_NOT_VERIFIED'::text
      end
    ]::text[],
    null::text
  );
$$;

comment on function public.kb_admin_path_approval_issues_v1(public.kb_source_paths) is
  'Private kb-admin helper: return fixed approval-check reason codes for a path row.';

revoke all on function public.kb_admin_path_approval_issues_v1(public.kb_source_paths)
  from public, anon, authenticated;
grant execute on function public.kb_admin_path_approval_issues_v1(public.kb_source_paths)
  to service_role;

-- ---------------------------------------------------------------------------
-- 1. Source create + accepted audit row, atomically.
--    Mirrors sources.create. New sources are always draft and HTML only.
-- ---------------------------------------------------------------------------
create function public.kb_admin_source_create_v1(
  p_actor uuid,
  p_name text,
  p_attribution_name text default '',
  p_attribution_text text default '',
  p_terms_url text default '',
  p_review_note text default ''
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.kb_sources%rowtype;
  v_audit_id uuid;
begin
  perform public.kb_admin_assert_actor_v1(p_actor);

  if p_name is null
    or p_attribution_name is null
    or p_attribution_text is null
    or p_terms_url is null
    or p_review_note is null then
    raise exception 'Source fields must not be null.' using errcode = '22023';
  end if;

  insert into public.kb_sources (
    name,
    status,
    attribution_name,
    attribution_text,
    terms_url,
    review_note,
    include_pdf,
    created_by,
    updated_by
  )
  values (
    p_name,
    'draft',
    p_attribution_name,
    p_attribution_text,
    p_terms_url,
    p_review_note,
    false,
    p_actor,
    p_actor
  )
  returning * into v_row;

  insert into public.kb_audit_log (actor_user_id, action, target_type, target_id, details)
  values (
    p_actor,
    'sources.create',
    'kb_source',
    v_row.id,
    jsonb_build_object('outcome', 'accepted', 'initial_status', 'draft')
  )
  returning id into v_audit_id;

  return jsonb_build_object(
    'outcome', 'created',
    'row', to_jsonb(v_row),
    'audit_id', v_audit_id
  );
end;
$$;

comment on function public.kb_admin_source_create_v1(uuid, text, text, text, text, text) is
  'Atomic kb-admin RPC: atomically create a draft source and append one safe audit row. service_role only.';

revoke all on function public.kb_admin_source_create_v1(uuid, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.kb_admin_source_create_v1(uuid, text, text, text, text, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- 2. Source update + accepted audit row, atomically.
--    Mirrors sources.update. Status is not editable here.
--    Enforces attribution and approval requirements inside the transaction.
-- ---------------------------------------------------------------------------
create function public.kb_admin_source_update_v1(
  p_actor uuid,
  p_source_id uuid,
  p_expected_updated_at timestamptz,
  p_patch jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.kb_sources%rowtype;
  v_prior public.kb_sources%rowtype;
  v_popped public.kb_sources%rowtype;
  v_next public.kb_sources%rowtype;
  v_allowed_fields constant text[] := array[
    'name',
    'attribution_name',
    'attribution_text',
    'terms_url',
    'review_note'
  ];
  v_changed_fields text[] := '{}';
  v_audit_id uuid;
begin
  perform public.kb_admin_assert_actor_v1(p_actor);

  if p_expected_updated_at is null then
    raise exception 'Expected updated_at is required.' using errcode = '22023';
  end if;
  if p_source_id is null then
    raise exception 'Source id is required.' using errcode = '22023';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    raise exception 'Patch must be a non-empty JSON object.' using errcode = '22023';
  end if;
  if (p_patch - v_allowed_fields) <> '{}'::jsonb then
    raise exception 'Patch contains a field that is not allowed.' using errcode = '22023';
  end if;

  select * into v_row
  from public.kb_sources
  where id = p_source_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;
  if v_row.updated_at is distinct from p_expected_updated_at then
    return jsonb_build_object('outcome', 'conflict', 'current_updated_at', v_row.updated_at);
  end if;

  v_prior := v_row;
  v_popped := jsonb_populate_record(v_row, p_patch);

  if v_popped.name is null
    or v_popped.attribution_name is null
    or v_popped.attribution_text is null
    or v_popped.terms_url is null
    or v_popped.review_note is null then
    raise exception 'Patch contains a null value for a required field.' using errcode = '22023';
  end if;

  v_next := v_row;

  if v_popped.name is distinct from v_row.name then
    v_next.name := v_popped.name;
    v_changed_fields := array_append(v_changed_fields, 'name');
  end if;
  if v_popped.attribution_name is distinct from v_row.attribution_name then
    v_next.attribution_name := v_popped.attribution_name;
    v_changed_fields := array_append(v_changed_fields, 'attribution_name');
  end if;
  if v_popped.attribution_text is distinct from v_row.attribution_text then
    v_next.attribution_text := v_popped.attribution_text;
    v_changed_fields := array_append(v_changed_fields, 'attribution_text');
  end if;
  if v_popped.terms_url is distinct from v_row.terms_url then
    v_next.terms_url := v_popped.terms_url;
    v_changed_fields := array_append(v_changed_fields, 'terms_url');
  end if;
  if v_popped.review_note is distinct from v_row.review_note then
    v_next.review_note := v_popped.review_note;
    v_changed_fields := array_append(v_changed_fields, 'review_note');
  end if;

  if cardinality(v_changed_fields) = 0 then
    return jsonb_build_object('outcome', 'unchanged', 'row', to_jsonb(v_row));
  end if;

  -- A paused source needs attribution. An approved source also needs a fully
  -- verified approved path. Both checks run under the source row lock.
  if v_next.status <> 'draft' then
    if not (
      char_length(btrim(v_next.attribution_name)) >= 2
      and char_length(btrim(v_next.attribution_text)) >= 10
      and v_next.terms_url ~ '^https://'
    ) then
      return jsonb_build_object('outcome', 'rejected', 'reason', 'SOURCE_ATTRIBUTION_INCOMPLETE');
    end if;
  end if;
  if v_next.status = 'approved'
    and not public.kb_admin_source_has_approved_path_v1(v_next.id, null) then
    return jsonb_build_object('outcome', 'rejected', 'reason', 'NO_APPROVED_PATH');
  end if;

  update public.kb_sources
  set name = v_next.name,
      attribution_name = v_next.attribution_name,
      attribution_text = v_next.attribution_text,
      terms_url = v_next.terms_url,
      review_note = v_next.review_note,
      updated_by = p_actor
  where id = p_source_id
  returning * into v_row;

  insert into public.kb_audit_log (actor_user_id, action, target_type, target_id, details)
  values (
    p_actor,
    'sources.update',
    'kb_source',
    v_row.id,
    jsonb_build_object(
      'outcome', 'accepted',
      'from_status', v_prior.status,
      'to_status', v_row.status,
      'changed_fields', to_jsonb(v_changed_fields)
    )
  )
  returning id into v_audit_id;

  return jsonb_build_object(
    'outcome', 'updated',
    'row', to_jsonb(v_row),
    'audit_id', v_audit_id
  );
end;
$$;

comment on function public.kb_admin_source_update_v1(uuid, uuid, timestamptz, jsonb) is
  'Atomic kb-admin RPC: atomically update editable source fields and append one safe audit row. service_role only.';

revoke all on function public.kb_admin_source_update_v1(uuid, uuid, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function public.kb_admin_source_update_v1(uuid, uuid, timestamptz, jsonb)
  to service_role;

-- ---------------------------------------------------------------------------
-- 3. Source status change + accepted audit row, atomically.
--    Mirrors sources.set_status. Enforces approval requirements and lock order.
-- ---------------------------------------------------------------------------
create function public.kb_admin_source_set_status_v1(
  p_actor uuid,
  p_source_id uuid,
  p_expected_updated_at timestamptz,
  p_to_status text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.kb_sources%rowtype;
  v_prior public.kb_sources%rowtype;
  v_audit_id uuid;
begin
  perform public.kb_admin_assert_actor_v1(p_actor);

  if p_expected_updated_at is null then
    raise exception 'Expected updated_at is required.' using errcode = '22023';
  end if;
  if p_source_id is null then
    raise exception 'Source id is required.' using errcode = '22023';
  end if;
  if p_to_status is null or p_to_status not in ('approved', 'paused') then
    raise exception 'Unsupported source status.' using errcode = '22023';
  end if;

  select * into v_row
  from public.kb_sources
  where id = p_source_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;
  if v_row.updated_at is distinct from p_expected_updated_at then
    return jsonb_build_object('outcome', 'conflict', 'current_updated_at', v_row.updated_at);
  end if;

  v_prior := v_row;

  if p_to_status = 'approved' then
    if v_prior.status = 'approved' then
      return jsonb_build_object('outcome', 'rejected', 'reason', 'INVALID_SOURCE_TRANSITION');
    end if;
    if not (
      char_length(btrim(v_prior.attribution_name)) >= 2
      and char_length(btrim(v_prior.attribution_text)) >= 10
      and v_prior.terms_url ~ '^https://'
    ) then
      return jsonb_build_object('outcome', 'rejected', 'reason', 'SOURCE_ATTRIBUTION_INCOMPLETE');
    end if;
    if not public.kb_admin_source_has_approved_path_v1(v_prior.id, null) then
      return jsonb_build_object('outcome', 'rejected', 'reason', 'NO_APPROVED_PATH');
    end if;
  else
    if v_prior.status <> 'approved' then
      return jsonb_build_object('outcome', 'rejected', 'reason', 'INVALID_SOURCE_TRANSITION');
    end if;
    if not (
      char_length(btrim(v_prior.attribution_name)) >= 2
      and char_length(btrim(v_prior.attribution_text)) >= 10
      and v_prior.terms_url ~ '^https://'
    ) then
      return jsonb_build_object('outcome', 'rejected', 'reason', 'SOURCE_ATTRIBUTION_INCOMPLETE');
    end if;
  end if;

  update public.kb_sources
  set status = p_to_status,
      updated_by = p_actor
  where id = p_source_id
  returning * into v_row;

  insert into public.kb_audit_log (actor_user_id, action, target_type, target_id, details)
  values (
    p_actor,
    'sources.set_status',
    'kb_source',
    v_row.id,
    jsonb_build_object(
      'outcome', 'accepted',
      'from_status', v_prior.status,
      'to_status', v_row.status
    )
  )
  returning id into v_audit_id;

  return jsonb_build_object(
    'outcome', 'updated',
    'row', to_jsonb(v_row),
    'audit_id', v_audit_id
  );
end;
$$;

comment on function public.kb_admin_source_set_status_v1(uuid, uuid, timestamptz, text) is
  'Atomic kb-admin RPC: atomically approve or pause a source and append one safe audit row. service_role only.';

revoke all on function public.kb_admin_source_set_status_v1(uuid, uuid, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.kb_admin_source_set_status_v1(uuid, uuid, timestamptz, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- 4. Source delete + accepted audit rows, atomically.
--    Mirrors sources.delete. Requires expected_updated_at. Blocks when runs or
--    documents exist. Cascaded paths get one audit row each in the same
--    transaction, plus one source audit row with the cascade count.
-- ---------------------------------------------------------------------------
create function public.kb_admin_source_delete_v1(
  p_actor uuid,
  p_source_id uuid,
  p_expected_updated_at timestamptz
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.kb_sources%rowtype;
  v_runs bigint;
  v_documents bigint;
  v_path_ids uuid[];
  v_path_id uuid;
  v_path_count integer;
  v_audit_id uuid;
begin
  perform public.kb_admin_assert_actor_v1(p_actor);

  if p_expected_updated_at is null then
    raise exception 'Expected updated_at is required.' using errcode = '22023';
  end if;
  if p_source_id is null then
    raise exception 'Source id is required.' using errcode = '22023';
  end if;

  select * into v_row
  from public.kb_sources
  where id = p_source_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;
  if v_row.updated_at is distinct from p_expected_updated_at then
    return jsonb_build_object('outcome', 'conflict', 'current_updated_at', v_row.updated_at);
  end if;

  select count(*) into v_runs
  from public.kb_ingestion_runs
  where source_id = p_source_id;

  select count(*) into v_documents
  from public.kb_documents
  where source_id = p_source_id;

  if v_runs > 0 or v_documents > 0 then
    return jsonb_build_object(
      'outcome', 'in_use',
      'runs', v_runs,
      'documents', v_documents
    );
  end if;

  select coalesce(array_agg(p.id order by p.id), '{}'::uuid[]) into v_path_ids
  from public.kb_source_paths p
  where p.source_id = p_source_id;

  v_path_count := coalesce(array_length(v_path_ids, 1), 0);

  begin
    delete from public.kb_sources where id = p_source_id;
  exception
    when foreign_key_violation then
      return jsonb_build_object(
        'outcome', 'in_use',
        'runs', v_runs,
        'documents', v_documents
      );
  end;

  foreach v_path_id in array v_path_ids loop
    insert into public.kb_audit_log (actor_user_id, action, target_type, target_id, details)
    values (
      p_actor,
      'paths.delete',
      'kb_source_path',
      v_path_id,
      jsonb_build_object(
        'outcome', 'accepted',
        'cause', 'source_delete',
        'source_id', p_source_id
      )
    );
  end loop;

  insert into public.kb_audit_log (actor_user_id, action, target_type, target_id, details)
  values (
    p_actor,
    'sources.delete',
    'kb_source',
    p_source_id,
    jsonb_build_object(
      'outcome', 'accepted',
      'cascaded_paths', v_path_count
    )
  )
  returning id into v_audit_id;

  return jsonb_build_object(
    'outcome', 'deleted',
    'id', p_source_id,
    'cascaded_paths', v_path_count,
    'audit_id', v_audit_id
  );
end;
$$;

comment on function public.kb_admin_source_delete_v1(uuid, uuid, timestamptz) is
  'Atomic kb-admin RPC: atomically check dependencies, delete a source, and audit the source and cascaded paths. service_role only.';

revoke all on function public.kb_admin_source_delete_v1(uuid, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.kb_admin_source_delete_v1(uuid, uuid, timestamptz)
  to service_role;

-- ---------------------------------------------------------------------------
-- 5. Path create + accepted audit row, atomically.
--    Mirrors paths.create. Locks the source row first, then inserts.
-- ---------------------------------------------------------------------------
create function public.kb_admin_path_create_v1(
  p_actor uuid,
  p_source_id uuid,
  p_path text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_source public.kb_sources%rowtype;
  v_row public.kb_source_paths%rowtype;
  v_audit_id uuid;
begin
  perform public.kb_admin_assert_actor_v1(p_actor);

  if p_source_id is null or p_path is null then
    raise exception 'Source id and path are required.' using errcode = '22023';
  end if;

  select * into v_source
  from public.kb_sources
  where id = p_source_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;

  begin
    insert into public.kb_source_paths (
      source_id,
      path,
      status,
      created_by,
      updated_by
    )
    values (
      p_source_id,
      p_path,
      'pending',
      p_actor,
      p_actor
    )
    returning * into v_row;
  exception
    when unique_violation then
      return jsonb_build_object('outcome', 'conflict', 'reason', 'PATH_ALREADY_EXISTS');
  end;

  insert into public.kb_audit_log (actor_user_id, action, target_type, target_id, details)
  values (
    p_actor,
    'paths.create',
    'kb_source_path',
    v_row.id,
    jsonb_build_object('outcome', 'accepted', 'initial_status', 'pending')
  )
  returning id into v_audit_id;

  return jsonb_build_object(
    'outcome', 'created',
    'row', to_jsonb(v_row),
    'audit_id', v_audit_id
  );
end;
$$;

comment on function public.kb_admin_path_create_v1(uuid, uuid, text) is
  'Atomic kb-admin RPC: atomically create a pending path and append one safe audit row. service_role only.';

revoke all on function public.kb_admin_path_create_v1(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.kb_admin_path_create_v1(uuid, uuid, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- 6. Path update (edit fields/evidence) + accepted audit row, atomically.
--    Mirrors paths.update. Locks source row first, then path row.
--    Verifier fields and status are not accepted in p_patch. No-op updates
--    return outcome = 'unchanged' and write no audit row.
-- ---------------------------------------------------------------------------
create function public.kb_admin_path_update_v1(
  p_actor uuid,
  p_path_id uuid,
  p_expected_updated_at timestamptz,
  p_patch jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_source public.kb_sources%rowtype;
  v_source_id uuid;
  v_row public.kb_source_paths%rowtype;
  v_prior public.kb_source_paths%rowtype;
  v_popped public.kb_source_paths%rowtype;
  v_next public.kb_source_paths%rowtype;
  v_allowed_fields constant text[] := array[
    'path',
    'collection_permission_basis',
    'collection_permission_reference',
    'collection_permission_recorded_at',
    'ai_processing_permission_basis',
    'ai_processing_permission_reference',
    'ai_processing_permission_recorded_at'
  ];
  v_changed_fields text[] := '{}';
  v_reason_codes text[] := '{}';
  v_documents bigint;
  v_path_changed boolean := false;
  v_collection_changed boolean := false;
  v_ai_changed boolean := false;
  v_collection_fields boolean := false;
  v_ai_fields boolean := false;
  v_note text;
  v_audit_id uuid;
begin
  perform public.kb_admin_assert_actor_v1(p_actor);

  if p_expected_updated_at is null then
    raise exception 'Expected updated_at is required.' using errcode = '22023';
  end if;
  if p_path_id is null then
    raise exception 'Path id is required.' using errcode = '22023';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    raise exception 'Patch must be a non-empty JSON object.' using errcode = '22023';
  end if;
  if (p_patch - v_allowed_fields) <> '{}'::jsonb then
    raise exception 'Patch contains a field that is not allowed.' using errcode = '22023';
  end if;

  -- Lock order: resolve source id, lock source row, then lock path row.
  select p.source_id into v_source_id
  from public.kb_source_paths p
  where p.id = p_path_id;

  if v_source_id is null then
    return jsonb_build_object('outcome', 'not_found');
  end if;

  select * into v_source
  from public.kb_sources
  where id = v_source_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;

  select * into v_row
  from public.kb_source_paths
  where id = p_path_id
    and source_id = v_source_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;
  if v_row.updated_at is distinct from p_expected_updated_at then
    return jsonb_build_object('outcome', 'conflict', 'current_updated_at', v_row.updated_at);
  end if;

  v_prior := v_row;
  v_popped := jsonb_populate_record(v_row, p_patch);

  if v_popped.path is null
    or v_popped.collection_permission_basis is null
    or v_popped.collection_permission_reference is null
    or v_popped.ai_processing_permission_basis is null
    or v_popped.ai_processing_permission_reference is null then
    raise exception 'Patch contains a null value for a required field.' using errcode = '22023';
  end if;

  v_path_changed := v_popped.path is distinct from v_prior.path;
  v_collection_fields :=
    (p_patch ? 'collection_permission_basis')
    or (p_patch ? 'collection_permission_reference')
    or (p_patch ? 'collection_permission_recorded_at');
  v_ai_fields :=
    (p_patch ? 'ai_processing_permission_basis')
    or (p_patch ? 'ai_processing_permission_reference')
    or (p_patch ? 'ai_processing_permission_recorded_at');

  if v_path_changed then
    select count(*) into v_documents
    from public.kb_documents d
    where d.path_id = p_path_id;

    if v_documents > 0 then
      return jsonb_build_object('outcome', 'in_use', 'documents', v_documents);
    end if;

    v_next := v_prior;
    v_next.path := v_popped.path;
    v_next.status := 'pending';
    v_next.public_access_status := 'not_checked';
    v_next.public_access_checked_at := null;
    v_next.public_access_verified_by := null;
    v_next.public_access_evidence_url := '';
    v_next.collection_permission_basis := 'not_established';
    v_next.collection_permission_reference := '';
    v_next.collection_permission_recorded_at := null;
    v_next.collection_evidence_verified_by := null;
    v_next.collection_evidence_verified_at := null;
    v_next.ai_processing_permission_basis := 'not_established';
    v_next.ai_processing_permission_reference := '';
    v_next.ai_processing_permission_recorded_at := null;
    v_next.ai_evidence_verified_by := null;
    v_next.ai_evidence_verified_at := null;

    if p_patch ? 'collection_permission_basis' then
      v_next.collection_permission_basis := v_popped.collection_permission_basis;
    end if;
    if p_patch ? 'collection_permission_reference' then
      v_next.collection_permission_reference := v_popped.collection_permission_reference;
    end if;
    if p_patch ? 'collection_permission_recorded_at' then
      v_next.collection_permission_recorded_at := v_popped.collection_permission_recorded_at;
    end if;
    if p_patch ? 'ai_processing_permission_basis' then
      v_next.ai_processing_permission_basis := v_popped.ai_processing_permission_basis;
    end if;
    if p_patch ? 'ai_processing_permission_reference' then
      v_next.ai_processing_permission_reference := v_popped.ai_processing_permission_reference;
    end if;
    if p_patch ? 'ai_processing_permission_recorded_at' then
      v_next.ai_processing_permission_recorded_at := v_popped.ai_processing_permission_recorded_at;
    end if;

    v_collection_changed := true;
    v_ai_changed := true;
  else
    v_collection_changed :=
      v_popped.collection_permission_basis is distinct from v_prior.collection_permission_basis
      or v_popped.collection_permission_reference is distinct from v_prior.collection_permission_reference
      or v_popped.collection_permission_recorded_at is distinct from v_prior.collection_permission_recorded_at;
    v_ai_changed :=
      v_popped.ai_processing_permission_basis is distinct from v_prior.ai_processing_permission_basis
      or v_popped.ai_processing_permission_reference is distinct from v_prior.ai_processing_permission_reference
      or v_popped.ai_processing_permission_recorded_at is distinct from v_prior.ai_processing_permission_recorded_at;

    if not v_collection_changed and not v_ai_changed then
      return jsonb_build_object('outcome', 'unchanged', 'row', to_jsonb(v_prior));
    end if;

    v_next := v_prior;
    v_next.collection_permission_basis := v_popped.collection_permission_basis;
    v_next.collection_permission_reference := v_popped.collection_permission_reference;
    v_next.collection_permission_recorded_at := v_popped.collection_permission_recorded_at;
    v_next.ai_processing_permission_basis := v_popped.ai_processing_permission_basis;
    v_next.ai_processing_permission_reference := v_popped.ai_processing_permission_reference;
    v_next.ai_processing_permission_recorded_at := v_popped.ai_processing_permission_recorded_at;

    if v_collection_changed then
      v_next.collection_evidence_verified_by := null;
      v_next.collection_evidence_verified_at := null;
    end if;
    if v_ai_changed then
      v_next.ai_evidence_verified_by := null;
      v_next.ai_evidence_verified_at := null;
    end if;
    if v_next.status = 'approved' then
      v_next.status := 'pending';
    end if;
  end if;

  -- Validate evidence consistency before writing.
  v_reason_codes := '{}';
  if v_next.collection_permission_basis = 'not_established' then
    if v_next.collection_permission_reference <> ''
      or v_next.collection_permission_recorded_at is not null then
      v_reason_codes := array_append(v_reason_codes, 'COLLECTION_EVIDENCE_INCONSISTENT');
    end if;
  else
    if char_length(btrim(v_next.collection_permission_reference)) < 10 then
      v_reason_codes := array_append(v_reason_codes, 'COLLECTION_REFERENCE_TOO_SHORT');
    end if;
    if v_next.collection_permission_recorded_at is null then
      v_reason_codes := array_append(v_reason_codes, 'COLLECTION_RECORDED_AT_REQUIRED');
    end if;
  end if;

  if v_next.ai_processing_permission_basis = 'not_established' then
    if v_next.ai_processing_permission_reference <> ''
      or v_next.ai_processing_permission_recorded_at is not null then
      v_reason_codes := array_append(v_reason_codes, 'AI_EVIDENCE_INCONSISTENT');
    end if;
  else
    if char_length(btrim(v_next.ai_processing_permission_reference)) < 10 then
      v_reason_codes := array_append(v_reason_codes, 'AI_REFERENCE_TOO_SHORT');
    end if;
    if v_next.ai_processing_permission_recorded_at is null then
      v_reason_codes := array_append(v_reason_codes, 'AI_RECORDED_AT_REQUIRED');
    end if;
  end if;

  if cardinality(v_reason_codes) > 0 then
    return jsonb_build_object(
      'outcome', 'rejected',
      'reason', 'EVIDENCE_INVALID',
      'reason_codes', to_jsonb(v_reason_codes)
    );
  end if;

  v_note := btrim(v_source.review_note);
  if char_length(v_note) > 0 then
    if (v_path_changed or v_collection_changed)
      and btrim(v_next.collection_permission_reference) = v_note then
      return jsonb_build_object('outcome', 'rejected', 'reason', 'REFERENCE_IS_REVIEW_NOTE');
    end if;
    if (v_path_changed or v_ai_changed)
      and btrim(v_next.ai_processing_permission_reference) = v_note then
      return jsonb_build_object('outcome', 'rejected', 'reason', 'REFERENCE_IS_REVIEW_NOTE');
    end if;
  end if;

  -- A demoted or reset path must not leave an approved source without a fully
  -- verified approved path.
  if v_source.status = 'approved'
    and v_prior.status = 'approved'
    and v_next.status <> 'approved'
    and not public.kb_admin_source_has_approved_path_v1(v_source.id, v_prior.id) then
    return jsonb_build_object('outcome', 'rejected', 'reason', 'LAST_APPROVED_PATH');
  end if;

  if v_next.path is distinct from v_prior.path then
    v_changed_fields := array_append(v_changed_fields, 'path');
  end if;
  if v_next.collection_permission_basis is distinct from v_prior.collection_permission_basis then
    v_changed_fields := array_append(v_changed_fields, 'collection_permission_basis');
  end if;
  if v_next.collection_permission_reference is distinct from v_prior.collection_permission_reference then
    v_changed_fields := array_append(v_changed_fields, 'collection_permission_reference');
  end if;
  if v_next.collection_permission_recorded_at is distinct from v_prior.collection_permission_recorded_at then
    v_changed_fields := array_append(v_changed_fields, 'collection_permission_recorded_at');
  end if;
  if v_next.ai_processing_permission_basis is distinct from v_prior.ai_processing_permission_basis then
    v_changed_fields := array_append(v_changed_fields, 'ai_processing_permission_basis');
  end if;
  if v_next.ai_processing_permission_reference is distinct from v_prior.ai_processing_permission_reference then
    v_changed_fields := array_append(v_changed_fields, 'ai_processing_permission_reference');
  end if;
  if v_next.ai_processing_permission_recorded_at is distinct from v_prior.ai_processing_permission_recorded_at then
    v_changed_fields := array_append(v_changed_fields, 'ai_processing_permission_recorded_at');
  end if;

  v_next.updated_by := p_actor;

  begin
    update public.kb_source_paths
    set path = v_next.path,
        status = v_next.status,
        public_access_status = v_next.public_access_status,
        public_access_checked_at = v_next.public_access_checked_at,
        public_access_verified_by = v_next.public_access_verified_by,
        public_access_evidence_url = v_next.public_access_evidence_url,
        collection_permission_basis = v_next.collection_permission_basis,
        collection_permission_reference = v_next.collection_permission_reference,
        collection_permission_recorded_at = v_next.collection_permission_recorded_at,
        collection_evidence_verified_by = v_next.collection_evidence_verified_by,
        collection_evidence_verified_at = v_next.collection_evidence_verified_at,
        ai_processing_permission_basis = v_next.ai_processing_permission_basis,
        ai_processing_permission_reference = v_next.ai_processing_permission_reference,
        ai_processing_permission_recorded_at = v_next.ai_processing_permission_recorded_at,
        ai_evidence_verified_by = v_next.ai_evidence_verified_by,
        ai_evidence_verified_at = v_next.ai_evidence_verified_at,
        updated_by = p_actor
    where id = p_path_id
    returning * into v_row;
  exception
    when unique_violation then
      return jsonb_build_object('outcome', 'conflict', 'reason', 'PATH_ALREADY_EXISTS');
  end;

  insert into public.kb_audit_log (actor_user_id, action, target_type, target_id, details)
  values (
    p_actor,
    'paths.update',
    'kb_source_path',
    v_row.id,
    jsonb_build_object(
      'outcome', 'accepted',
      'from_status', v_prior.status,
      'to_status', v_row.status,
      'path_changed', v_path_changed,
      'public_access_reset', v_path_changed,
      'collection_verification_reset', v_path_changed or v_collection_changed,
      'ai_verification_reset', v_path_changed or v_ai_changed,
      'changed_fields', to_jsonb(v_changed_fields)
    )
  )
  returning id into v_audit_id;

  return jsonb_build_object(
    'outcome', 'updated',
    'row', to_jsonb(v_row),
    'audit_id', v_audit_id
  );
end;
$$;

comment on function public.kb_admin_path_update_v1(uuid, uuid, timestamptz, jsonb) is
  'Atomic kb-admin RPC: atomically edit path fields, reset affected verification, demote approved paths, and audit safely. service_role only.';

revoke all on function public.kb_admin_path_update_v1(uuid, uuid, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function public.kb_admin_path_update_v1(uuid, uuid, timestamptz, jsonb)
  to service_role;

-- ---------------------------------------------------------------------------
-- 7. Path verification + accepted audit row, atomically.
--    Mirrors paths.verify_evidence. Verifier fields and times come from p_actor
--    and now(), never from caller patch values. Locks source row first.
-- ---------------------------------------------------------------------------
create function public.kb_admin_path_verify_evidence_v1(
  p_actor uuid,
  p_path_id uuid,
  p_expected_updated_at timestamptz,
  p_check text,
  p_decision text,
  p_evidence_url text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_source public.kb_sources%rowtype;
  v_source_id uuid;
  v_row public.kb_source_paths%rowtype;
  v_prior public.kb_source_paths%rowtype;
  v_next public.kb_source_paths%rowtype;
  v_reason_codes text[] := '{}';
  v_new_url text;
  v_evidence_changed boolean := false;
  v_audit_id uuid;
begin
  perform public.kb_admin_assert_actor_v1(p_actor);

  if p_expected_updated_at is null then
    raise exception 'Expected updated_at is required.' using errcode = '22023';
  end if;
  if p_path_id is null then
    raise exception 'Path id is required.' using errcode = '22023';
  end if;
  if p_check is null or p_check not in ('public_access', 'collection', 'ai_processing') then
    raise exception 'Unsupported evidence check.' using errcode = '22023';
  end if;
  if p_decision is null or p_decision not in ('verified', 'blocked', 'unverified') then
    raise exception 'Unsupported evidence decision.' using errcode = '22023';
  end if;
  if p_check <> 'public_access' and p_decision = 'blocked' then
    raise exception 'Decision is not valid for this check.' using errcode = '22023';
  end if;
  if p_check <> 'public_access' and p_evidence_url is not null then
    raise exception 'Evidence URL is only allowed for public access.' using errcode = '22023';
  end if;
  if p_decision = 'unverified' and p_evidence_url is not null then
    raise exception 'Evidence URL is not allowed for an unverified decision.' using errcode = '22023';
  end if;
  if p_check = 'public_access'
    and p_evidence_url is not null
    and char_length(p_evidence_url) > 500 then
    raise exception 'Evidence URL is too long.' using errcode = '22023';
  end if;
  if p_check = 'public_access'
    and p_evidence_url is not null
    and p_evidence_url <> ''
    and p_evidence_url !~ '^https://' then
    raise exception 'Evidence URL must use https.' using errcode = '22023';
  end if;

  -- Lock order: resolve source id, lock source row, then lock path row.
  select p.source_id into v_source_id
  from public.kb_source_paths p
  where p.id = p_path_id;

  if v_source_id is null then
    return jsonb_build_object('outcome', 'not_found');
  end if;

  select * into v_source
  from public.kb_sources
  where id = v_source_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;

  select * into v_row
  from public.kb_source_paths
  where id = p_path_id
    and source_id = v_source_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;
  if v_row.updated_at is distinct from p_expected_updated_at then
    return jsonb_build_object('outcome', 'conflict', 'current_updated_at', v_row.updated_at);
  end if;

  v_prior := v_row;
  v_next := v_prior;

  if p_check = 'public_access' then
    if p_decision = 'verified' then
      v_new_url := coalesce(p_evidence_url, v_prior.public_access_evidence_url);
      v_evidence_changed := v_new_url is distinct from v_prior.public_access_evidence_url;
      v_next.public_access_status := 'verified';
      v_next.public_access_checked_at := now();
      v_next.public_access_verified_by := p_actor;
      v_next.public_access_evidence_url := v_new_url;
      if v_prior.status = 'approved'
        and (v_prior.public_access_status <> 'verified' or v_evidence_changed) then
        v_next.status := 'pending';
      end if;
    elsif p_decision = 'blocked' then
      v_new_url := coalesce(p_evidence_url, v_prior.public_access_evidence_url);
      v_evidence_changed := v_new_url is distinct from v_prior.public_access_evidence_url;
      v_next.public_access_status := 'blocked';
      v_next.public_access_checked_at := now();
      v_next.public_access_verified_by := null;
      v_next.public_access_evidence_url := v_new_url;
      if v_prior.status = 'approved' then
        v_next.status := 'pending';
      end if;
    else
      v_next.public_access_status := 'not_checked';
      v_next.public_access_checked_at := null;
      v_next.public_access_verified_by := null;
      v_next.public_access_evidence_url := '';
      if v_prior.status = 'approved' then
        v_next.status := 'pending';
      end if;
    end if;
  elsif p_check = 'collection' then
    if p_decision = 'verified' then
      if v_prior.collection_permission_basis = 'not_established' then
        v_reason_codes := array_append(v_reason_codes, 'BASIS_NOT_ESTABLISHED');
      end if;
      if char_length(btrim(v_prior.collection_permission_reference)) < 10 then
        v_reason_codes := array_append(v_reason_codes, 'REFERENCE_TOO_SHORT');
      end if;
      if v_prior.collection_permission_recorded_at is null then
        v_reason_codes := array_append(v_reason_codes, 'RECORDED_AT_MISSING');
      end if;
      if cardinality(v_reason_codes) > 0 then
        return jsonb_build_object(
          'outcome', 'rejected',
          'reason', 'EVIDENCE_NOT_RECORDED',
          'reason_codes', to_jsonb(v_reason_codes)
        );
      end if;
      v_next.collection_evidence_verified_by := p_actor;
      v_next.collection_evidence_verified_at := now();
    else
      v_next.collection_evidence_verified_by := null;
      v_next.collection_evidence_verified_at := null;
      if v_prior.status = 'approved' then
        v_next.status := 'pending';
      end if;
    end if;
  else
    if p_decision = 'verified' then
      if v_prior.ai_processing_permission_basis = 'not_established' then
        v_reason_codes := array_append(v_reason_codes, 'BASIS_NOT_ESTABLISHED');
      end if;
      if char_length(btrim(v_prior.ai_processing_permission_reference)) < 10 then
        v_reason_codes := array_append(v_reason_codes, 'REFERENCE_TOO_SHORT');
      end if;
      if v_prior.ai_processing_permission_recorded_at is null then
        v_reason_codes := array_append(v_reason_codes, 'RECORDED_AT_MISSING');
      end if;
      if cardinality(v_reason_codes) > 0 then
        return jsonb_build_object(
          'outcome', 'rejected',
          'reason', 'EVIDENCE_NOT_RECORDED',
          'reason_codes', to_jsonb(v_reason_codes)
        );
      end if;
      v_next.ai_evidence_verified_by := p_actor;
      v_next.ai_evidence_verified_at := now();
    else
      v_next.ai_evidence_verified_by := null;
      v_next.ai_evidence_verified_at := null;
      if v_prior.status = 'approved' then
        v_next.status := 'pending';
      end if;
    end if;
  end if;

  if v_source.status = 'approved'
    and v_prior.status = 'approved'
    and v_next.status <> 'approved'
    and not public.kb_admin_source_has_approved_path_v1(v_source.id, v_prior.id) then
    return jsonb_build_object('outcome', 'rejected', 'reason', 'LAST_APPROVED_PATH');
  end if;

  v_next.updated_by := p_actor;

  update public.kb_source_paths
  set status = v_next.status,
      public_access_status = v_next.public_access_status,
      public_access_checked_at = v_next.public_access_checked_at,
      public_access_verified_by = v_next.public_access_verified_by,
      public_access_evidence_url = v_next.public_access_evidence_url,
      collection_evidence_verified_by = v_next.collection_evidence_verified_by,
      collection_evidence_verified_at = v_next.collection_evidence_verified_at,
      ai_evidence_verified_by = v_next.ai_evidence_verified_by,
      ai_evidence_verified_at = v_next.ai_evidence_verified_at,
      updated_by = p_actor
  where id = p_path_id
  returning * into v_row;

  insert into public.kb_audit_log (actor_user_id, action, target_type, target_id, details)
  values (
    p_actor,
    'paths.verify_evidence',
    'kb_source_path',
    v_row.id,
    jsonb_build_object(
      'outcome', 'accepted',
      'check', p_check,
      'decision', p_decision,
      'previous_status', v_prior.status,
      'new_status', v_row.status,
      'evidence_changed', v_evidence_changed
    )
  )
  returning id into v_audit_id;

  return jsonb_build_object(
    'outcome', 'updated',
    'row', to_jsonb(v_row),
    'audit_id', v_audit_id
  );
end;
$$;

comment on function public.kb_admin_path_verify_evidence_v1(uuid, uuid, timestamptz, text, text, text) is
  'Atomic kb-admin RPC: atomically verify or reset evidence using server actor and time, demote approved paths, and audit safely. service_role only.';

revoke all on function public.kb_admin_path_verify_evidence_v1(uuid, uuid, timestamptz, text, text, text)
  from public, anon, authenticated;
grant execute on function public.kb_admin_path_verify_evidence_v1(uuid, uuid, timestamptz, text, text, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- 8. Path status change + accepted audit row, atomically.
--    Mirrors paths.set_status. Enforces approval checks and prevents demoting
--    the last valid approved path of an approved source. Locks source first.
-- ---------------------------------------------------------------------------
create function public.kb_admin_path_set_status_v1(
  p_actor uuid,
  p_path_id uuid,
  p_expected_updated_at timestamptz,
  p_to_status text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_source public.kb_sources%rowtype;
  v_source_id uuid;
  v_row public.kb_source_paths%rowtype;
  v_prior public.kb_source_paths%rowtype;
  v_next public.kb_source_paths%rowtype;
  v_issues text[];
  v_audit_id uuid;
begin
  perform public.kb_admin_assert_actor_v1(p_actor);

  if p_expected_updated_at is null then
    raise exception 'Expected updated_at is required.' using errcode = '22023';
  end if;
  if p_path_id is null then
    raise exception 'Path id is required.' using errcode = '22023';
  end if;
  if p_to_status is null or p_to_status not in ('approved', 'rejected', 'pending') then
    raise exception 'Unsupported path status.' using errcode = '22023';
  end if;

  -- Lock order: resolve source id, lock source row, then lock path row.
  select p.source_id into v_source_id
  from public.kb_source_paths p
  where p.id = p_path_id;

  if v_source_id is null then
    return jsonb_build_object('outcome', 'not_found');
  end if;

  select * into v_source
  from public.kb_sources
  where id = v_source_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;

  select * into v_row
  from public.kb_source_paths
  where id = p_path_id
    and source_id = v_source_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;
  if v_row.updated_at is distinct from p_expected_updated_at then
    return jsonb_build_object('outcome', 'conflict', 'current_updated_at', v_row.updated_at);
  end if;

  v_prior := v_row;

  if p_to_status = 'approved' then
    if v_prior.status = 'approved' then
      return jsonb_build_object('outcome', 'rejected', 'reason', 'INVALID_PATH_TRANSITION');
    end if;
    v_issues := public.kb_admin_path_approval_issues_v1(v_prior);
    if cardinality(v_issues) > 0 then
      return jsonb_build_object(
        'outcome', 'rejected',
        'reason', 'APPROVAL_CHECKS_INCOMPLETE',
        'reason_codes', to_jsonb(v_issues)
      );
    end if;
  elsif p_to_status = 'rejected' then
    if v_prior.status = 'rejected' then
      return jsonb_build_object('outcome', 'rejected', 'reason', 'INVALID_PATH_TRANSITION');
    end if;
  else
    if v_prior.status = 'pending' then
      return jsonb_build_object('outcome', 'rejected', 'reason', 'INVALID_PATH_TRANSITION');
    end if;
  end if;

  if v_source.status = 'approved'
    and v_prior.status = 'approved'
    and p_to_status <> 'approved'
    and not public.kb_admin_source_has_approved_path_v1(v_source.id, v_prior.id) then
    return jsonb_build_object('outcome', 'rejected', 'reason', 'LAST_APPROVED_PATH');
  end if;

  v_next := v_prior;
  v_next.status := p_to_status;
  v_next.updated_by := p_actor;

  update public.kb_source_paths
  set status = v_next.status,
      updated_by = p_actor
  where id = p_path_id
  returning * into v_row;

  insert into public.kb_audit_log (actor_user_id, action, target_type, target_id, details)
  values (
    p_actor,
    'paths.set_status',
    'kb_source_path',
    v_row.id,
    jsonb_build_object(
      'outcome', 'accepted',
      'from_status', v_prior.status,
      'to_status', v_row.status
    )
  )
  returning id into v_audit_id;

  return jsonb_build_object(
    'outcome', 'updated',
    'row', to_jsonb(v_row),
    'audit_id', v_audit_id
  );
end;
$$;

comment on function public.kb_admin_path_set_status_v1(uuid, uuid, timestamptz, text) is
  'Atomic kb-admin RPC: atomically approve, reject, or reopen a path, protect last approved path, and audit safely. service_role only.';

revoke all on function public.kb_admin_path_set_status_v1(uuid, uuid, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.kb_admin_path_set_status_v1(uuid, uuid, timestamptz, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- 9. Path delete + accepted audit row, atomically.
--    Mirrors paths.delete. Requires expected_updated_at. Blocks when documents
--    exist, or when this is the last valid approved path of an approved source.
-- ---------------------------------------------------------------------------
create function public.kb_admin_path_delete_v1(
  p_actor uuid,
  p_path_id uuid,
  p_expected_updated_at timestamptz
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_source public.kb_sources%rowtype;
  v_source_id uuid;
  v_row public.kb_source_paths%rowtype;
  v_prior public.kb_source_paths%rowtype;
  v_documents bigint;
  v_audit_id uuid;
begin
  perform public.kb_admin_assert_actor_v1(p_actor);

  if p_expected_updated_at is null then
    raise exception 'Expected updated_at is required.' using errcode = '22023';
  end if;
  if p_path_id is null then
    raise exception 'Path id is required.' using errcode = '22023';
  end if;

  -- Lock order: resolve source id, lock source row, then lock path row.
  select p.source_id into v_source_id
  from public.kb_source_paths p
  where p.id = p_path_id;

  if v_source_id is null then
    return jsonb_build_object('outcome', 'not_found');
  end if;

  select * into v_source
  from public.kb_sources
  where id = v_source_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;

  select * into v_row
  from public.kb_source_paths
  where id = p_path_id
    and source_id = v_source_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;
  if v_row.updated_at is distinct from p_expected_updated_at then
    return jsonb_build_object('outcome', 'conflict', 'current_updated_at', v_row.updated_at);
  end if;

  v_prior := v_row;

  select count(*) into v_documents
  from public.kb_documents d
  where d.path_id = p_path_id;

  if v_documents > 0 then
    return jsonb_build_object('outcome', 'in_use', 'documents', v_documents);
  end if;

  if v_source.status = 'approved'
    and v_prior.status = 'approved'
    and not public.kb_admin_source_has_approved_path_v1(v_source.id, v_prior.id) then
    return jsonb_build_object('outcome', 'rejected', 'reason', 'LAST_APPROVED_PATH');
  end if;

  begin
    delete from public.kb_source_paths where id = p_path_id;
  exception
    when foreign_key_violation then
      return jsonb_build_object('outcome', 'in_use', 'documents', v_documents);
  end;

  insert into public.kb_audit_log (actor_user_id, action, target_type, target_id, details)
  values (
    p_actor,
    'paths.delete',
    'kb_source_path',
    p_path_id,
    jsonb_build_object(
      'outcome', 'accepted',
      'was_approved', v_prior.status = 'approved'
    )
  )
  returning id into v_audit_id;

  return jsonb_build_object(
    'outcome', 'deleted',
    'id', p_path_id,
    'audit_id', v_audit_id
  );
end;
$$;

comment on function public.kb_admin_path_delete_v1(uuid, uuid, timestamptz) is
  'Atomic kb-admin RPC: atomically check documents and last-approved-path guard, delete a path, and audit safely. service_role only.';

revoke all on function public.kb_admin_path_delete_v1(uuid, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.kb_admin_path_delete_v1(uuid, uuid, timestamptz)
  to service_role;

commit;
