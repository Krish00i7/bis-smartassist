-- BIS SmartAssist base application schema (reconstructed baseline).
-- Defines the profile and chat tables that existed before the kb_* migrations.
-- Safe on an existing project: tables, policies and the auth trigger are only
-- created when absent, and grants are reset to the documented least-privilege set.

begin;

-- 1. Profiles: one row per auth user. Role is read-only to the browser and is
--    managed by a trusted server-side path.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  role text not null default 'user',
  created_at timestamptz not null default now(),
  constraint profiles_role_check check (role in ('user', 'admin'))
);

alter table public.profiles enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'profiles'
      and policyname = 'Users can view their own profile'
  ) then
    create policy "Users can view their own profile"
      on public.profiles for select to authenticated
      using (id = (select auth.uid()));
  end if;
end $$;

revoke all on table public.profiles from public, anon, authenticated, service_role;
grant select on table public.profiles to authenticated;
grant select on table public.profiles to service_role;

-- 2. New auth users get a profile row through this trigger.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, new.raw_user_meta_data ->> 'full_name');
  return new;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth' and c.relname = 'users'
      and t.tgname = 'on_auth_user_created' and not t.tgisinternal
  ) then
    create trigger on_auth_user_created
      after insert on auth.users
      for each row execute function public.handle_new_user();
  end if;
end $$;

-- 3. Conversations: owned by one auth user. Language and updated_at columns
--    are added later by migration 20261222000000_kb_rag_pgvector.sql.
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'New conversation',
  created_at timestamptz not null default now()
);

alter table public.conversations enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conversations' and policyname = 'Users can create their conversations') then
    create policy "Users can create their conversations"
      on public.conversations for insert to authenticated
      with check (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conversations' and policyname = 'Users can view their conversations') then
    create policy "Users can view their conversations"
      on public.conversations for select to authenticated
      using (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conversations' and policyname = 'Users can update their conversations') then
    create policy "Users can update their conversations"
      on public.conversations for update to authenticated
      using (user_id = (select auth.uid()))
      with check (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conversations' and policyname = 'Users can delete their conversations') then
    create policy "Users can delete their conversations"
      on public.conversations for delete to authenticated
      using (user_id = (select auth.uid()));
  end if;
end $$;

revoke all on table public.conversations from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.conversations to authenticated;
grant select, insert, update, delete on table public.conversations to service_role;

-- 4. Messages: owned through their conversation. The citations column is
--    added later by migration 20261222000000_kb_rag_pgvector.sql.
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender text not null,
  content text not null,
  created_at timestamptz not null default now(),
  constraint messages_sender_check check (sender in ('user', 'assistant'))
);

alter table public.messages enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'messages' and policyname = 'Users can view messages in their conversations') then
    create policy "Users can view messages in their conversations"
      on public.messages for select to authenticated
      using (
        exists (
          select 1 from public.conversations c
          where c.id = messages.conversation_id and c.user_id = (select auth.uid())
        )
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'messages' and policyname = 'Users can insert their own messages') then
    create policy "Users can insert their own messages"
      on public.messages for insert to authenticated
      with check (
        sender = 'user'
        and exists (
          select 1 from public.conversations c
          where c.id = messages.conversation_id and c.user_id = (select auth.uid())
        )
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'messages' and policyname = 'Users can delete messages in their conversations') then
    create policy "Users can delete messages in their conversations"
      on public.messages for delete to authenticated
      using (
        exists (
          select 1 from public.conversations c
          where c.id = messages.conversation_id and c.user_id = (select auth.uid())
        )
      );
  end if;
end $$;

revoke all on table public.messages from public, anon, authenticated, service_role;
grant select, insert, delete on table public.messages to authenticated;
grant select, insert, delete on table public.messages to service_role;

commit;
