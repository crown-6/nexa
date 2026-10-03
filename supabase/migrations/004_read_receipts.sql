-- Nexa: delivery and read receipts, plus unread counts

alter table public.conversation_members
  add column last_delivered_at timestamptz not null default now();

-- Let clients watch receipts change in real time.
alter publication supabase_realtime add table public.conversation_members;

-- The chat list, with unread counts worked out in the database.
create view public.conversation_overview
with (security_invoker = on) as
select
  c.id              as conversation_id,
  c.type,
  c.title,
  c.last_message_at,
  m.user_id,
  m.last_read_at,
  m.last_delivered_at,
  m.muted_until,
  (
    select count(*)
    from public.messages msg
    where msg.conversation_id = c.id
      and msg.sender_id <> m.user_id
      and msg.deleted_at is null
      and msg.created_at > m.last_read_at
  ) as unread_count
from public.conversations c
join public.conversation_members m on m.conversation_id = c.id;

grant select on public.conversation_overview to authenticated;