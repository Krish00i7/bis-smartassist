-- ManakMitra Milestone 5 follow-up: keep user and assistant messages in a stable order.
-- Both messages are inserted in one transaction, so now() gives them the same timestamp.
-- The assistant message gets a timestamp 1 millisecond later. Conversation updated_at
-- matches the last message. No table or permission changes.
begin;

create or replace function public.kb_chat_append_messages_v1(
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
  v_user_at timestamptz := now();
  v_assistant_at timestamptz := now() + interval '1 millisecond';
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
      v_assistant_at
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

  insert into public.messages (conversation_id, sender, content, citations, created_at)
  values (v_conv.id, 'user', btrim(p_user_content), '[]'::jsonb, v_user_at)
  returning * into v_user_msg;

  insert into public.messages (conversation_id, sender, content, citations, created_at)
  values (v_conv.id, 'assistant', btrim(p_assistant_content), p_citations, v_assistant_at)
  returning * into v_assistant_msg;

  update public.conversations
  set language = p_language, updated_at = v_assistant_at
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

revoke all on function public.kb_chat_append_messages_v1(uuid, uuid, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.kb_chat_append_messages_v1(uuid, uuid, text, text, text, text, jsonb) to service_role;

commit;
