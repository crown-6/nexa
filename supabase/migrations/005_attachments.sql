-- Nexa: file attachments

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

-- A private bucket. Nothing in it is reachable by URL alone.
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 26214400)
on conflict (id) do nothing;

-- Files are stored under <conversation_id>/..., so the first folder in
-- the path decides who may read or write them.
create policy "Members read conversation files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'attachments'
    and public.is_member(((storage.foldername(name))[1])::uuid)
  );

create policy "Members upload conversation files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'attachments'
    and public.is_member(((storage.foldername(name))[1])::uuid)
  );

create policy "Owners delete their own files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and owner = auth.uid());