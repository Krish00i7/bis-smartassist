-- ManakMitra Milestone 6: original ManakMitra guides in the knowledge base.
-- Non-destructive. Adds a separate flag for original guides so they never mix
-- with BIS website content or synthetic test documents. Original guides are
-- written by ManakMitra and link to official BIS reference pages. They do not
-- require automated crawling or BIS collection permission.

begin;

-- ---------------------------------------------------------------------------
-- 1. Flags and constraints for original ManakMitra guides.
-- ---------------------------------------------------------------------------
alter table public.kb_sources
  add column is_original_guide boolean not null default false;

alter table public.kb_sources
  add constraint kb_sources_synthetic_or_original check (
    not (is_synthetic and is_original_guide)
  );

alter table public.kb_sources
  drop constraint kb_sources_approval_details,
  add constraint kb_sources_approval_details check (
    status = 'draft'
    or (
      char_length(btrim(attribution_name)) >= 2
      and char_length(btrim(attribution_text)) >= 10
      and (terms_url ~ '^https://' or is_original_guide)
    )
  );

alter table public.kb_documents
  add column is_original_guide boolean not null default false;

alter table public.kb_documents
  add constraint kb_documents_synthetic_or_original check (
    not (is_synthetic and is_original_guide)
  );

alter table public.kb_documents
  drop constraint kb_documents_url_matches_path,
  drop constraint kb_documents_url_shape,
  drop constraint kb_documents_content_type_check;

alter table public.kb_documents
  add constraint kb_documents_url_matches_path check (
    (is_synthetic = false and is_original_guide = false and url = 'https://www.bis.gov.in' || path)
    or (is_synthetic = true and is_original_guide = false and url = 'https://synthetic.manakmitra.invalid' || path)
    or (
      is_synthetic = false
      and is_original_guide = true
      and url ~ '^https://www\.bis\.gov\.in(/[A-Za-z0-9._~/-]*)?$'
    )
  ),
  add constraint kb_documents_url_shape check (
    (
      is_synthetic = false
      and is_original_guide = false
      and url ~ '^https://www\.bis\.gov\.in(/[A-Za-z0-9._~/-]*)?$'
    )
    or (
      is_synthetic = true
      and is_original_guide = false
      and url ~ '^https://synthetic\.manakmitra\.invalid(/[A-Za-z0-9._~/-]*)?$'
    )
    or (
      is_synthetic = false
      and is_original_guide = true
      and url ~ '^https://www\.bis\.gov\.in(/[A-Za-z0-9._~/-]*)?$'
    )
  ),
  add constraint kb_documents_content_type_check check (
    content_type in ('text/html', 'application/xhtml+xml')
    or (is_original_guide = true and content_type = 'text/markdown')
  );

comment on column public.kb_sources.is_original_guide is
  'True for the ManakMitra Editorial source of original educational guides. Never true for BIS content or synthetic test data.';
comment on column public.kb_documents.is_original_guide is
  'True for original ManakMitra guides. Their url is an official BIS reference page, not the content source.';

-- ---------------------------------------------------------------------------
-- 2. Embedding candidates and vector search include approved original guides.
-- ---------------------------------------------------------------------------
create or replace function public.kb_embedding_candidates_v1(p_limit integer default 64)
returns table (
  chunk_id uuid,
  document_version_id uuid,
  document_id uuid,
  title text,
  heading_path text,
  content text,
  is_synthetic boolean
)
language sql
stable
security invoker
set search_path = public
as $$
  with latest_versions as (
    select distinct on (v.document_id)
      v.id,
      v.document_id,
      v.title
    from public.kb_document_versions v
    order by v.document_id, v.version_number desc
  )
  select
    c.id as chunk_id,
    c.document_version_id,
    v.document_id,
    coalesce(nullif(btrim(v.title), ''), d.title, d.path) as title,
    c.heading_path,
    c.content,
    d.is_synthetic
  from public.kb_chunks c
  join latest_versions v on v.id = c.document_version_id
  join public.kb_documents d on d.id = v.document_id
  join public.kb_sources s on s.id = d.source_id
  where c.embedding is null
    and (
      (
        d.is_synthetic = false
        and s.is_synthetic = false
        and d.is_original_guide = s.is_original_guide
        and s.status = 'approved'
      )
      or (
        d.is_synthetic = true
        and s.is_synthetic = true
        and d.is_original_guide = false
        and s.is_original_guide = false
      )
    )
  order by c.created_at, c.id
  limit least(greatest(coalesce(p_limit, 64), 1), 200);
$$;

comment on function public.kb_embedding_candidates_v1(integer) is
  'Returns latest-version chunks without embeddings for approved real BIS sources, approved original ManakMitra guides, and labelled synthetic test documents.';

drop function public.kb_vector_search_v1(text, integer, double precision, boolean);

create function public.kb_vector_search_v1(
  p_query_embedding text,
  p_match_count integer default 6,
  p_min_similarity double precision default 0.35,
  p_include_synthetic boolean default false
)
returns table (
  chunk_id uuid,
  document_id uuid,
  document_version_id uuid,
  source_id uuid,
  source_name text,
  attribution_name text,
  url text,
  path text,
  title text,
  heading_path text,
  content text,
  similarity double precision,
  is_synthetic boolean,
  is_original_guide boolean,
  language text
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with latest_versions as (
    select distinct on (v.document_id)
      v.id,
      v.document_id,
      v.title,
      v.language
    from public.kb_document_versions v
    order by v.document_id, v.version_number desc
  )
  select
    c.id as chunk_id,
    d.id as document_id,
    v.id as document_version_id,
    s.id as source_id,
    s.name as source_name,
    s.attribution_name,
    d.url,
    d.path,
    coalesce(nullif(btrim(v.title), ''), d.title, d.path) as title,
    c.heading_path,
    c.content,
    1 - (c.embedding <=> p_query_embedding::extensions.vector(768)) as similarity,
    d.is_synthetic,
    d.is_original_guide,
    v.language
  from public.kb_chunks c
  join latest_versions v on v.id = c.document_version_id
  join public.kb_documents d on d.id = v.document_id
  join public.kb_sources s on s.id = d.source_id
  where c.embedding is not null
    and (
      (
        d.is_synthetic = false
        and s.is_synthetic = false
        and d.is_original_guide = s.is_original_guide
        and s.status = 'approved'
      )
      or (
        d.is_synthetic = true
        and s.is_synthetic = true
        and d.is_original_guide = false
        and s.is_original_guide = false
        and p_include_synthetic = true
      )
    )
    and (1 - (c.embedding <=> p_query_embedding::extensions.vector(768))) >= coalesce(p_min_similarity, 0.35)
  order by c.embedding <=> p_query_embedding::extensions.vector(768)
  limit least(greatest(coalesce(p_match_count, 6), 1), 20);
$$;

comment on function public.kb_vector_search_v1(text, integer, double precision, boolean) is
  'Cosine similarity search over latest-version chunk embeddings, including approved original ManakMitra guides. Synthetic test documents only when p_include_synthetic is true. Service role only.';

revoke all on function public.kb_vector_search_v1(text, integer, double precision, boolean) from public, anon, authenticated;
grant execute on function public.kb_vector_search_v1(text, integer, double precision, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Source approval: original guide sources need an imported guide document,
--    not an approved BIS crawl path.
-- ---------------------------------------------------------------------------
create or replace function public.kb_admin_source_set_status_v1(
  p_actor uuid,
  p_source_id uuid,
  p_expected_updated_at timestamptz,
  p_to_status text
)
returns jsonb
language plpgsql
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
      and (v_prior.terms_url ~ '^https://' or v_prior.is_original_guide)
    ) then
      return jsonb_build_object('outcome', 'rejected', 'reason', 'SOURCE_ATTRIBUTION_INCOMPLETE');
    end if;
    if v_prior.is_original_guide then
      if not exists (
        select 1
        from public.kb_documents d
        where d.source_id = v_prior.id
          and d.is_original_guide = true
      ) then
        return jsonb_build_object('outcome', 'rejected', 'reason', 'NO_ORIGINAL_GUIDE_DOCUMENT');
      end if;
    elsif not public.kb_admin_source_has_approved_path_v1(v_prior.id, null) then
      return jsonb_build_object('outcome', 'rejected', 'reason', 'NO_APPROVED_PATH');
    end if;
  else
    if v_prior.status <> 'approved' then
      return jsonb_build_object('outcome', 'rejected', 'reason', 'INVALID_SOURCE_TRANSITION');
    end if;
    if not (
      char_length(btrim(v_prior.attribution_name)) >= 2
      and char_length(btrim(v_prior.attribution_text)) >= 10
      and (v_prior.terms_url ~ '^https://' or v_prior.is_original_guide)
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

-- ---------------------------------------------------------------------------
-- 4. Manual import of original ManakMitra guides. No crawling or fetching.
-- ---------------------------------------------------------------------------
create function public.kb_original_guide_upsert_v1(
  p_actor uuid,
  p_slug text,
  p_title text,
  p_reference_url text,
  p_sections jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_slug text := btrim(coalesce(p_slug, ''));
  v_title text := btrim(coalesce(p_title, ''));
  v_url text := btrim(coalesce(p_reference_url, ''));
  v_source public.kb_sources%rowtype;
  v_doc public.kb_documents%rowtype;
  v_latest public.kb_document_versions%rowtype;
  v_path text;
  v_path_id uuid;
  v_content text;
  v_sha text;
  v_heading text;
  v_chunk text;
  v_section jsonb;
  v_version_number integer;
  v_version_id uuid;
  v_chunk_index integer := 0;
  v_chunk_count integer := 0;
  v_outcome text := 'created';
  v_audit_id uuid;
begin
  perform public.kb_admin_assert_actor_v1(p_actor);

  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_slug) not between 3 and 80 then
    raise exception 'invalid guide slug' using errcode = '22023';
  end if;
  if char_length(v_title) not between 4 and 200 then
    raise exception 'invalid guide title' using errcode = '22023';
  end if;
  if v_url !~ '^https://www\.bis\.gov\.in(/[A-Za-z0-9._~/-]*)?$' then
    raise exception 'invalid official reference url' using errcode = '22023';
  end if;
  if p_sections is null or jsonb_typeof(p_sections) <> 'array'
    or jsonb_array_length(p_sections) = 0 or jsonb_array_length(p_sections) > 50 then
    raise exception 'invalid guide sections' using errcode = '22023';
  end if;

  v_content := v_title || E'\n\n';
  for v_section in select value from jsonb_array_elements(p_sections) loop
    if jsonb_typeof(v_section) <> 'object' then
      raise exception 'invalid guide section' using errcode = '22023';
    end if;
    v_heading := btrim(coalesce(v_section->>'heading', ''));
    v_chunk := btrim(coalesce(v_section->>'content', ''));
    if char_length(v_heading) not between 2 and 160
      or char_length(v_chunk) not between 1 and 20000 then
      raise exception 'invalid guide section content' using errcode = '22023';
    end if;
    v_content := v_content || '## ' || v_heading || E'\n\n' || v_chunk || E'\n\n';
  end loop;
  if char_length(v_content) > 1000000 then
    raise exception 'guide is too long' using errcode = '22023';
  end if;
  v_sha := encode(extensions.digest(convert_to(v_content, 'UTF8'), 'sha256'), 'hex');

  select * into v_source
  from public.kb_sources
  where is_original_guide = true
  order by created_at
  limit 1
  for update;
  if not found then
    insert into public.kb_sources (
      name, status, attribution_name, attribution_text, terms_url, review_note,
      include_pdf, is_synthetic, is_original_guide, created_by, updated_by
    )
    values (
      'ManakMitra Original Guides',
      'approved',
      'ManakMitra Editorial',
      'Original ManakMitra educational guide. Not official BIS content. Follow the linked official BIS pages for current requirements.',
      '',
      'Original ManakMitra guides with official BIS reference links. No automated BIS collection and no copied BIS text.',
      false, false, true, p_actor, p_actor
    )
    returning * into v_source;
  end if;

  v_path := '/guides/' || v_slug;
  insert into public.kb_source_paths (source_id, path, status, created_by, updated_by)
  values (v_source.id, v_path, 'pending', p_actor, p_actor)
  on conflict (source_id, path) do nothing;
  select id into v_path_id
  from public.kb_source_paths
  where source_id = v_source.id and path = v_path;

  select * into v_doc
  from public.kb_documents
  where source_id = v_source.id and url = v_url
  for update;
  if not found then
    insert into public.kb_documents (
      source_id, path_id, path, url, title, content_type, status, is_synthetic,
      is_original_guide, last_success_at, first_seen_at, last_fetched_at
    )
    values (
      v_source.id, v_path_id, v_path, v_url, v_title, 'text/markdown', 'fetched',
      false, true, now(), now(), now()
    )
    returning * into v_doc;
  else
    update public.kb_documents
    set path_id = v_path_id,
        path = v_path,
        title = v_title,
        content_type = 'text/markdown',
        status = 'fetched',
        is_original_guide = true,
        last_success_at = now(),
        updated_at = now()
    where id = v_doc.id
    returning * into v_doc;
  end if;

  select * into v_latest
  from public.kb_document_versions
  where document_id = v_doc.id
  order by version_number desc
  limit 1;

  if v_latest.id is not null and v_latest.content_sha256 = v_sha and v_latest.title = v_title then
    v_outcome := 'unchanged';
    v_version_id := v_latest.id;
    v_version_number := v_latest.version_number;
    select count(*) into v_chunk_count
    from public.kb_chunks
    where document_version_id = v_latest.id;
  else
    v_version_number := coalesce(v_latest.version_number, 0) + 1;
    insert into public.kb_document_versions (
      document_id, version_number, content_sha256, content_text, title, language,
      word_count, char_count, http_status, fetched_at
    )
    values (
      v_doc.id,
      v_version_number,
      v_sha,
      v_content,
      v_title,
      'en',
      regexp_count(btrim(v_content), '\s+') + 1,
      char_length(v_content),
      200,
      now()
    )
    returning id into v_version_id;

    for v_section in select value from jsonb_array_elements(p_sections) loop
      v_heading := btrim(coalesce(v_section->>'heading', ''));
      v_chunk := btrim(coalesce(v_section->>'content', ''));
      insert into public.kb_chunks (
        document_version_id, chunk_index, content, content_sha256, heading_path,
        char_count, metadata
      )
      values (
        v_version_id,
        v_chunk_index,
        v_chunk,
        encode(extensions.digest(convert_to(v_chunk, 'UTF8'), 'sha256'), 'hex'),
        v_heading,
        char_length(v_chunk),
        jsonb_build_object(
          'original_guide', true,
          'slug', v_slug,
          'reference_url', v_url,
          'heading', v_heading
        )
      );
      v_chunk_index := v_chunk_index + 1;
      v_chunk_count := v_chunk_count + 1;
    end loop;

    if v_version_number > 1 then
      v_outcome := 'updated';
    end if;
  end if;

  insert into public.kb_audit_log (actor_user_id, action, target_type, target_id, details)
  values (
    p_actor,
    'guides.import',
    'kb_document',
    v_doc.id,
    jsonb_build_object(
      'outcome', 'accepted',
      'result', v_outcome,
      'version_number', v_version_number,
      'chunk_count', v_chunk_count
    )
  )
  returning id into v_audit_id;

  return jsonb_build_object(
    'outcome', v_outcome,
    'source_id', v_source.id,
    'document_id', v_doc.id,
    'version_id', v_version_id,
    'version_number', v_version_number,
    'chunk_count', v_chunk_count,
    'audit_id', v_audit_id
  );
end;
$$;

comment on function public.kb_original_guide_upsert_v1(uuid, text, text, text, jsonb) is
  'Imports or updates one original ManakMitra guide with official BIS reference and chunks. No network fetch. Service role only.';

revoke all on function public.kb_original_guide_upsert_v1(uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.kb_original_guide_upsert_v1(uuid, text, text, text, jsonb) to service_role;

commit;
