-- Nexa: schema that was applied directly in the dashboard
--
-- Everything in this file already exists in the live database. It was
-- run through the Supabase SQL editor and never saved as a migration.
-- This file records it so the repo matches what is running.
-- Do not run it against the live project.
--
-- Foreign key on-delete behaviour for message_attachments was not part
-- of the export and is assumed to cascade like the rest of the schema.

-- Delivery ticks
alter table public.conversation_members
  add column last_delivered_at timestamptz not null default now();

-- Attachments
create type public.attachment_kind as enum ('image', 'video', 'audio', 'document');

create table public.message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  kind public.attachment_kind not null,
  storage_path text not null,
  original_name text not null,
  mime_type text not null,
  size_bytes bigint not null,
  width integer,
  height integer,
  duration_seconds numeric,
  created_at timestamptz not null default now()
);

create index message_attachments_message_idx
  on public.message_attachments (message_id);

alter table public.message_attachments enable row level security;

create policy "Members read attachments"
  on public.message_attachments for select to authenticated
  using (public.is_member(conversation_id));

create policy "Senders add attachments"
  on public.message_attachments for insert to authenticated
  with check (
    public.is_member(conversation_id)
    and exists (
      select 1 from public.messages m
      where m.id = message_id and m.sender_id = auth.uid()
    )
  );

-- Editing rules, enforced in the database rather than the app.
create function public.guard_message_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Identity and placement can never change.
  if new.id is distinct from old.id
     or new.conversation_id is distinct from old.conversation_id
     or new.sender_id is distinct from old.sender_id
     or new.created_at is distinct from old.created_at
     or new.reply_to_id is distinct from old.reply_to_id then
    raise exception 'Only the message text can be edited';
  end if;

  -- Deleting is a separate action and has its own rules, so let a
  -- change to deleted_at through as long as the text is left alone.
  if new.deleted_at is distinct from old.deleted_at then
    if new.body is distinct from old.body then
      raise exception 'Cannot edit and delete in the same change';
    end if;
    return new;
  end if;

  -- Nothing actually changed.
  if new.body is not distinct from old.body then
    return new;
  end if;

  if old.deleted_at is not null then
    raise exception 'Cannot edit a deleted message';
  end if;

  if old.body is null then
    raise exception 'Only text messages can be edited';
  end if;

  if new.body is null or length(btrim(new.body)) = 0 then
    raise exception 'A message cannot be emptied by editing';
  end if;

  if now() - old.created_at > interval '15 minutes' then
    raise exception 'Messages can only be edited within 15 minutes';
  end if;

  new.edited_at := now();
  return new;
end;
$$;

create trigger messages_guard_edit
  before update on public.messages
  for each row execute function public.guard_message_edit();

-- Chat list: one row per conversation per member, with an unread count.
-- security_invoker means the caller's RLS applies, so you only see your own rows.
create view public.conversation_overview
with (security_invoker = on) as
select
  c.id as conversation_id,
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

-- Storage buckets
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('attachments', 'attachments', false, 26214400, null),
  ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

-- Attachments live under <conversation_id>/...
create policy "Members read conversation files"
  on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and public.is_member((storage.foldername(name))[1]::uuid));

create policy "Members upload conversation files"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and public.is_member((storage.foldername(name))[1]::uuid));

create policy "Owners delete their own files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and owner = auth.uid());

-- Avatars live under <user_id>/...
create policy "Avatars are publicly readable"
  on storage.objects for select
  using (bucket_id = 'avatars');

create policy "Users upload own avatar"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users update own avatar"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users delete own avatar"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Realtime for read receipts and attachments.
alter publication supabase_realtime add table public.conversation_members;
alter publication supabase_realtime add table public.message_attachments;
