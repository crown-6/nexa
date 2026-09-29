-- Nexa: conversations, members and messages

create type public.conversation_type as enum ('direct', 'group', 'channel');

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  type public.conversation_type not null default 'direct',
  title text,
  avatar_url text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  muted_until timestamptz,
  primary key (conversation_id, user_id)
);

create index conversation_members_user_idx
  on public.conversation_members (user_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid references auth.users(id) on delete set null,
  body text,
  reply_to_id uuid references public.messages(id) on delete set null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);

create index messages_conversation_idx
  on public.messages (conversation_id, created_at desc);

-- Membership check. This has to be a security definer function: a policy on
-- conversation_members that queries conversation_members would recurse forever.
create function public.is_member(p_conversation uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.conversation_members m
    where m.conversation_id = p_conversation
      and m.user_id = auth.uid()
  );
$$;

grant execute on function public.is_member(uuid) to authenticated;

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

create policy "Members read their conversations"
  on public.conversations for select to authenticated
  using (public.is_member(id));

create policy "Users create conversations"
  on public.conversations for insert to authenticated
  with check (created_by = auth.uid());

create policy "Members read the member list"
  on public.conversation_members for select to authenticated
  using (public.is_member(conversation_id));

create policy "Creator or self can add members"
  on public.conversation_members for insert to authenticated
  with check (
    user_id = auth.uid()
    or exists (
      select 1 from public.conversations c
      where c.id = conversation_id and c.created_by = auth.uid()
    )
  );

create policy "Members update their own membership"
  on public.conversation_members for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "Members can leave"
  on public.conversation_members for delete to authenticated
  using (user_id = auth.uid());

create policy "Members read messages"
  on public.messages for select to authenticated
  using (public.is_member(conversation_id));

create policy "Members send messages"
  on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and public.is_member(conversation_id));

create policy "Senders edit their own messages"
  on public.messages for update to authenticated
  using (sender_id = auth.uid())
  with check (sender_id = auth.uid());

-- Keep the chat list sorted by recent activity.
create function public.bump_conversation()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  update public.conversations
     set last_message_at = new.created_at
   where id = new.conversation_id;
  return new;
end;
$$;

create trigger messages_bump_conversation
  after insert on public.messages
  for each row execute function public.bump_conversation();

-- Open the existing one to one chat with someone, or start one.
create function public.start_direct_conversation(p_other uuid)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
begin
  if v_me is null then
    raise exception 'Not signed in';
  end if;
  if p_other = v_me then
    raise exception 'Cannot message yourself';
  end if;

  select c.id into v_id
  from public.conversations c
  join public.conversation_members a
    on a.conversation_id = c.id and a.user_id = v_me
  join public.conversation_members b
    on b.conversation_id = c.id and b.user_id = p_other
  where c.type = 'direct'
  limit 1;

  if v_id is not null then
    return v_id;
  end if;

  insert into public.conversations (type, created_by)
  values ('direct', v_me)
  returning id into v_id;

  insert into public.conversation_members (conversation_id, user_id)
  values (v_id, v_me), (v_id, p_other);

  return v_id;
end;
$$;

grant execute on function public.start_direct_conversation(uuid) to authenticated;

-- Turn on realtime delivery for messages.
alter publication supabase_realtime add table public.messages;
