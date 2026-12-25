-- Rollback for migration 20261222000000_kb_rag_pgvector.
-- Apply only after the Milestone 5 functions are undeployed and with explicit approval.
-- Data in the new columns (embeddings, language, citations) is lost.

begin;

drop function public.kb_chat_append_messages_v1(uuid, uuid, text, text, text, text, jsonb);
drop function public.kb_vector_search_v1(text, integer, double precision, boolean);
drop function public.kb_chunk_set_embedding_v1(uuid, text, text);
drop function public.kb_embedding_candidates_v1(integer);

drop index public.messages_conversation_created_idx;
drop index public.conversations_user_updated_idx;

drop trigger conversations_set_updated_at on public.conversations;

alter table public.messages
  drop constraint messages_citations_array,
  drop column citations;

alter table public.conversations
  drop constraint conversations_language_format,
  drop column updated_at,
  drop column language;

alter table public.kb_documents
  drop constraint kb_documents_url_shape,
  drop constraint kb_documents_url_matches_path,
  drop column is_synthetic;

alter table public.kb_documents
  add constraint kb_documents_url_matches_path check (
    url = 'https://www.bis.gov.in' || path
  ),
  add constraint kb_documents_url_shape check (
    url ~ '^https://www\.bis\.gov\.in(/[A-Za-z0-9._~/-]*)?$'
    and position('?' in url) = 0
    and position('#' in url) = 0
    and position(chr(92) in url) = 0
    and position('%' in url) = 0
    and char_length(url) <= 2000
  );

alter table public.kb_sources
  drop column is_synthetic;

drop index public.kb_chunks_embedding_hnsw_idx;
alter table public.kb_chunks
  drop constraint kb_chunks_embedding_details,
  drop constraint kb_chunks_embedding_model_length,
  drop column embedding_created_at,
  drop column embedding_model,
  drop column embedding;

-- The vector extension may be shared by other features. Do not drop it here.

commit;
