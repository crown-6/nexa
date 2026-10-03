-- 013_bio.sql (part a)
alter table public.profiles
  add column if not exists bio text
    default 'Hey there! I am using Nexa.',
  add column if not exists bio_visible boolean not null default true;

alter table public.profiles
  add constraint bio_length check (bio is null or char_length(bio) <= 160);