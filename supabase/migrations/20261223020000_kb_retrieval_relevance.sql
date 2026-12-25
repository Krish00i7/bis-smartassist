-- ManakMitra Milestone 6 follow-up: retrieval relevance for citations.
-- Keeps the existing pgvector search. Adds an optional topic path filter so a
-- question about one BIS topic cannot pull passages from unrelated guides.
-- Raises the default similarity floor from 0.35 to 0.40.

begin;

drop function public.kb_vector_search_v1(text, integer, double precision, boolean);

create function public.kb_vector_search_v1(
  p_query_embedding text,
  p_match_count integer default 6,
  p_min_similarity double precision default 0.40,
  p_include_synthetic boolean default false,
  p_topic_paths text[] default null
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
as $q$
with latest_versions as (
  select distinct on (v.document_id) v.id, v.document_id, v.title, v.language
  from public.kb_document_versions v
  order by v.document_id, v.version_number desc
),
scored as (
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
      (d.is_synthetic = false and s.is_synthetic = false and d.is_original_guide = s.is_original_guide and s.status = 'approved')
      or (d.is_synthetic = true and s.is_synthetic = true and d.is_original_guide = false and s.is_original_guide = false and p_include_synthetic = true)
    )
    and (1 - (c.embedding <=> p_query_embedding::extensions.vector(768))) >= coalesce(p_min_similarity, 0.40)
)
select
  scored.chunk_id,
  scored.document_id,
  scored.document_version_id,
  scored.source_id,
  scored.source_name,
  scored.attribution_name,
  scored.url,
  scored.path,
  scored.title,
  scored.heading_path,
  scored.content,
  scored.similarity,
  scored.is_synthetic,
  scored.is_original_guide,
  scored.language
from scored
where p_topic_paths is null
   or cardinality(p_topic_paths) = 0
   or scored.path = any(p_topic_paths)
order by scored.similarity desc
limit least(greatest(coalesce(p_match_count, 6), 1), 20);
$q$;

comment on function public.kb_vector_search_v1(text, integer, double precision, boolean, text[]) is
  'Cosine similarity search over latest-version chunk embeddings. Includes approved original ManakMitra guides and, only when requested, labelled synthetic test documents. Optional p_topic_paths limits results to the named document paths. Service role only.';

revoke all on function public.kb_vector_search_v1(text, integer, double precision, boolean, text[]) from public, anon, authenticated;
grant execute on function public.kb_vector_search_v1(text, integer, double precision, boolean, text[]) to service_role;

commit;
