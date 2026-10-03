-- Nexa: clear chat, block and report (safe to re-run)

-- ---------- CLEAR CHAT ----------

alter table public.conversation_members
  add column if not exists cleared_before timestamptz;

create or replace function public.chat_cleared_before(p_conversation uuid)
returns timestamptz language sql security definer set search_path = '' stable as $$
  select m.cleared_before
  from public.conversation_members m
  where m.conversation_id = p_conversation and m.user_id = auth.uid();
$$;

grant execute on function public.chat_cleared_before(uuid) to authenticated;

-- ---------- BLOCKING ----------

create table if not exists public.blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint no_self_block check (blocker_id <> blocked_id)
);

alter table public.blocks enable row level security;

drop policy if exists "You see only your own blocks" on public.blocks;
create policy "You see only your own blocks"
  on public.blocks for select to authenticated
  using (blocker_id = auth.uid());

drop policy if exists "You block for yourself" on public.blocks;
create policy "You block for yourself"
  on public.blocks for insert to authenticated
  with check (blocker_id = auth.uid());

drop policy if exists "You unblock for yourself" on public.blocks;
create policy "You unblock for yourself"
  on public.blocks for delete to authenticated
  using (blocker_id = auth.uid());

create or replace function public.i_blocked(p_user uuid)
returns boolean language sql security definer set search_path = '' stable as $$
  select exists (
    select 1 from public.blocks b
    where b.blocker_id = auth.uid() and b.blocked_id = p_user
  );
$$;

grant execute on function public.i_blocked(uuid) to authenticated;

-- ---------- REPORTS ----------

do $$ begin
  if not exists (select 1 from pg_type where typname = 'report_reason') then
    create type public.report_reason as enum
      ('spam','harassment','inappropriate_content','impersonation','other');
  end if;
  if not exists (select 1 from pg_type where typname = 'report_status') then
    create type public.report_status as enum
      ('open','reviewing','actioned','dismissed');
  end if;
end $$;

alter table public.profiles
  add column if not exists is_moderator boolean not null default false;

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reported_user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  message_id uuid references public.messages(id) on delete set null,
  reason public.report_reason not null,
  details text,
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  constraint no_self_report check (reporter_id <> reported_user_id)
);

create index if not exists reports_status_idx
  on public.reports (status, created_at desc);

alter table public.reports enable row level security;

create or replace function public.is_moderator()
returns boolean language sql security definer set search_path = '' stable as $$
  select coalesce(
    (select p.is_moderator from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

grant execute on function public.is_moderator() to authenticated;

drop policy if exists "Anyone can file a report" on public.reports;
create policy "Anyone can file a report"
  on public.reports for insert to authenticated
  with check (reporter_id = auth.uid());

drop policy if exists "Only moderators read reports" on public.reports;
create policy "Only moderators read reports"
  on public.reports for select to authenticated
  using (public.is_moderator());

drop policy if exists "Only moderators update reports" on public.reports;
create policy "Only moderators update reports"
  on public.reports for update to authenticated
  using (public.is_moderator());

-- ---------- THE READ RULE, REBUILT LAST ----------

drop policy if exists "Members read messages" on public.messages;
create policy "Members read messages"
  on public.messages for select to authenticated
  using (
    public.is_member(conversation_id)
    and not exists (
      select 1 from public.message_hides h
      where h.message_id = messages.id and h.user_id = auth.uid()
    )
    and created_at > coalesce(
      public.chat_cleared_before(conversation_id),
      '-infinity'::timestamptz
    )
    and (
      sender_id is null
      or sender_id = auth.uid()
      or not public.i_blocked(sender_id)
    )
  );