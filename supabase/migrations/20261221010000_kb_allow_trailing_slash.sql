-- ManakMitra Milestone 4: allow genuine BIS canonical URLs that end with a slash.
-- Non-destructive: only relaxes two path CHECK constraints. Existing paths remain valid.
-- Still rejects empty segments, duplicate slashes, dot segments, query strings, fragments,
-- percent encoding, backslashes, non-ASCII characters, and PDF paths.

begin;

alter table public.kb_source_paths
  drop constraint kb_source_paths_path_canonical;

alter table public.kb_source_paths
  add constraint kb_source_paths_path_canonical check (
    path ~ '^/[A-Za-z0-9._~/-]*$'
    and char_length(path) between 1 and 300
    and path !~ '(^|/)\.{1,2}(/|$)'
    and path !~ '//'
  );

alter table public.kb_documents
  drop constraint kb_documents_path_canonical;

alter table public.kb_documents
  add constraint kb_documents_path_canonical check (
    path ~ '^/[A-Za-z0-9._~/-]*$'
    and char_length(path) between 1 and 300
    and path !~ '(^|/)\.{1,2}(/|$)'
    and path !~ '//'
  );

commit;
