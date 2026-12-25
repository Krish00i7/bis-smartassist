-- ManakMitra Milestone 5: pgvector embeddings, semantic search and RAG chat support.
-- Non-destructive: enables pgvector, adds nullable embedding columns and metadata,
-- adds chat metadata columns, and adds service-role-only RPC functions.
-- Existing KB tables, RLS default-deny, and real BIS source/path approval rules are unchanged.
-- Synthetic test documents are labelled and kept separate from approved BIS sources.

begin;

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------
-- 1. Embeddings on existing kb_chunks (no duplicate chunk table).
-- ---------------------------------------------------------------------------
alter table public.kb_chunks
  add column embedding extensions.vector(768),
  add column embedding_model text not null default '',
  add column embedding_created_at timestamptz;

alter table public.kb_chunks
  add constraint kb_chunks_embedding_model_length check (
    char_length(embedding_model) <= 100
  ),
  add constraint kb_chunks_embedding_details check (
    (embedding is null and embedding_model = '' and embedding_created_at is null)
    or (embedding is not null and char_length(embedding_model) >= 2 and embedding_created_at is not null)
  );

comment on column public.kb_chunks.embedding is
  '768-dimension Gemini embedding for semantic search. Null until the embedding worker fills it.';
comment on column public.kb_chunks.embedding_model is
  'Embedding model id used for this chunk. Empty when embedding is null.';

create index kb_chunks_embedding_hnsw_idx
  on public.kb_chunks
  using hnsw (embedding extensions.vector_cosine_ops)
  where embedding is not null;

-- ---------------------------------------------------------------------------
-- 2. Clearly labelled synthetic test sources/documents, separate from BIS.
--    Real BIS documents keep is_synthetic = false and still require the exact
--    https://www.bis.gov.in origin. Synthetic documents use the reserved
--    https://synthetic.manakmitra.invalid origin so they can never be confused
--    with BIS URLs.
-- ---------------------------------------------------------------------------
alter table public.kb_sources
  add column is_synthetic boolean not null default false;

alter table public.kb_documents
  add column is_synthetic boolean not null default false;

alter table public.kb_documents
  drop constraint kb_documents_url_matches_path,
  drop constraint kb_documents_url_shape;

alter table public.kb_documents
  add constraint kb_documents_url_matches_path check (
    (is_synthetic = false and url = 'https://www.bis.gov.in' || path)
    or (is_synthetic = true and url = 'https://synthetic.manakmitra.invalid' || path)
  ),
  add constraint kb_documents_url_shape check (
    (
      is_synthetic = false
      and url ~ '^https://www\.bis\.gov\.in(/[A-Za-z0-9._~/-]*)?$'
    )
    or (
      is_synthetic = true
      and url ~ '^https://synthetic\.manakmitra\.invalid(/[A-Za-z0-9._~/-]*)?$'
    )
  )
  not valid;

-- The existing rows (none for documents) are validated; new rows are checked.
alter table public.kb_documents
  validate constraint kb_documents_url_matches_path;
alter table public.kb_documents
  validate constraint kb_documents_url_shape;

comment on column public.kb_sources.is_synthetic is
  'True only for clearly labelled original synthetic test sources. Never true for BIS content.';
comment on column public.kb_documents.is_synthetic is
  'True only for synthetic test documents on https://synthetic.manakmitra.invalid.';

-- ---------------------------------------------------------------------------
-- 3. Existing chat tables: store language, citations and updated_at.
--    Existing RLS policies and ownership rules are kept as they are.
-- ---------------------------------------------------------------------------
alter table public.conversations
  add column language text not null default 'en',
  add column updated_at timestamptz not null default now();

alter table public.conversations
  add constraint conversations_language_format check (language ~ '^[a-z]{2}$');

alter table public.messages
  add column citations jsonb not null default '[]'::jsonb;

alter table public.messages
  add constraint messages_citations_array check (jsonb_typeof(citations) = 'array');

create index conversations_user_updated_idx
  on public.conversations (user_id, updated_at desc);
create index messages_conversation_created_idx
  on public.messages (conversation_id, created_at, id);

create trigger conversations_set_updated_at
before update on public.conversations
for each row execute function public.kb_mm_touch_updated_at_v1();

-- ---------------------------------------------------------------------------
-- 4. Service-role-only RPC functions for embeddings and vector search.
-- ---------------------------------------------------------------------------
create function public.kb_embedding_candidates_v1(p_limit integer default 64)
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
      (d.is_synthetic = false and s.is_synthetic = false and s.status = 'approved')
      or (d.is_synthetic = true and s.is_synthetic = true)
    )
  order by c.created_at, c.id
  limit least(greatest(coalesce(p_limit, 64), 1), 200);
$$;

comment on function public.kb_embedding_candidates_v1(integer) is
  'Returns latest-version chunks without embeddings for approved real sources and labelled synthetic test documents.';

create function public.kb_chunk_set_embedding_v1(
  p_chunk_id uuid,
  p_embedding text,
  p_model text
)
returns boolean
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare
  v_count integer;
begin
  if p_chunk_id is null then
    return false;
  end if;
  if p_model is null or char_length(btrim(p_model)) < 2 or char_length(p_model) > 100 then
    raise exception 'invalid embedding model' using errcode = '22023';
  end if;

  update public.kb_chunks
  set embedding = p_embedding::extensions.vector(768),
      embedding_model = btrim(p_model),
      embedding_created_at = now()
  where id = p_chunk_id;

  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

comment on function public.kb_chunk_set_embedding_v1(uuid, text, text) is
  'Stores one 768-dimension embedding on a chunk. Service role only.';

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
    v.language
  from public.kb_chunks c
  join latest_versions v on v.id = c.document_version_id
  join public.kb_documents d on d.id = v.document_id
  join public.kb_sources s on s.id = d.source_id
  where c.embedding is not null
    and (
      (d.is_synthetic = false and s.is_synthetic = false and s.status = 'approved')
      or (d.is_synthetic = true and s.is_synthetic = true and p_include_synthetic = true)
    )
    and (1 - (c.embedding <=> p_query_embedding::extensions.vector(768))) >= coalesce(p_min_similarity, 0.35)
  order by c.embedding <=> p_query_embedding::extensions.vector(768)
  limit least(greatest(coalesce(p_match_count, 6), 1), 20);
$$;

comment on function public.kb_vector_search_v1(text, integer, double precision, boolean) is
  'Cosine similarity search over latest-version chunk embeddings. Synthetic test documents only when p_include_synthetic is true. Service role only.';

create function public.kb_chat_append_messages_v1(
  p_user_id uuid,
  p_conversation_id uuid,
  p_title text,
  p_language text,
  p_user_content text,
  p_assistant_content text,
  p_citations jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_conv public.conversations;
  v_user_msg public.messages;
  v_assistant_msg public.messages;
  v_created boolean := false;
begin
  if p_user_id is null then
    raise exception 'missing user' using errcode = '22023';
  end if;
  if p_user_content is null or char_length(btrim(p_user_content)) not between 1 and 2000 then
    raise exception 'invalid user message' using errcode = '22023';
  end if;
  if p_assistant_content is null or char_length(btrim(p_assistant_content)) not between 1 and 12000 then
    raise exception 'invalid assistant message' using errcode = '22023';
  end if;
  if p_language is null or p_language !~ '^[a-z]{2}$' then
    raise exception 'invalid language' using errcode = '22023';
  end if;
  if p_citations is null or jsonb_typeof(p_citations) <> 'array' then
    raise exception 'invalid citations' using errcode = '22023';
  end if;

  if p_conversation_id is null then
    insert into public.conversations (user_id, title, language, updated_at)
    values (
      p_user_id,
      left(coalesce(nullif(btrim(p_title), ''), 'New conversation'), 120),
      p_language,
      now()
    )
    returning * into v_conv;
    v_created := true;
  else
    select * into v_conv
    from public.conversations
    where id = p_conversation_id and user_id = p_user_id
    for update;
    if not found then
      return jsonb_build_object('outcome', 'not_found');
    end if;
  end if;

  insert into public.messages (conversation_id, sender, content, citations)
  values (v_conv.id, 'user', btrim(p_user_content), '[]'::jsonb)
  returning * into v_user_msg;

  insert into public.messages (conversation_id, sender, content, citations)
  values (v_conv.id, 'assistant', btrim(p_assistant_content), p_citations)
  returning * into v_assistant_msg;

  update public.conversations
  set language = p_language, updated_at = now()
  where id = v_conv.id
  returning * into v_conv;

  return jsonb_build_object(
    'outcome', 'ok',
    'created', v_created,
    'conversation', to_jsonb(v_conv),
    'user_message', to_jsonb(v_user_msg),
    'assistant_message', to_jsonb(v_assistant_msg)
  );
end;
$$;

comment on function public.kb_chat_append_messages_v1(uuid, uuid, text, text, text, text, jsonb) is
  'Atomically creates a conversation if needed and appends the user and assistant messages for the validated owner. Service role only.';

revoke all on function public.kb_embedding_candidates_v1(integer) from public, anon, authenticated;
revoke all on function public.kb_chunk_set_embedding_v1(uuid, text, text) from public, anon, authenticated;
revoke all on function public.kb_vector_search_v1(text, integer, double precision, boolean) from public, anon, authenticated;
revoke all on function public.kb_chat_append_messages_v1(uuid, uuid, text, text, text, text, jsonb) from public, anon, authenticated;

grant execute on function public.kb_embedding_candidates_v1(integer) to service_role;
grant execute on function public.kb_chunk_set_embedding_v1(uuid, text, text) to service_role;
grant execute on function public.kb_vector_search_v1(text, integer, double precision, boolean) to service_role;
grant execute on function public.kb_chat_append_messages_v1(uuid, uuid, text, text, text, text, jsonb) to service_role;

commit;
