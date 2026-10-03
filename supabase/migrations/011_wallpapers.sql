-- Nexa: chat wallpapers

alter table public.profiles
  add column if not exists wallpaper text;

alter table public.conversation_members
  add column if not exists wallpaper text;

insert into storage.buckets (id, name, public, file_size_limit)
values ('wallpapers', 'wallpapers', false, 10485760)
on conflict (id) do nothing;

drop policy if exists "Users read their own wallpapers" on storage.objects;
create policy "Users read their own wallpapers"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'wallpapers'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users upload their own wallpapers" on storage.objects;
create policy "Users upload their own wallpapers"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'wallpapers'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users delete their own wallpapers" on storage.objects;
create policy "Users delete their own wallpapers"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'wallpapers'
    and (storage.foldername(name))[1] = auth.uid()::text
  );