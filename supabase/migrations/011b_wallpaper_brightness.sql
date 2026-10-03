-- Nexa: per-person wallpaper brightness

alter table public.profiles
  add column if not exists wallpaper_brightness smallint not null default 70
  check (wallpaper_brightness between 20 and 140);

alter table public.conversation_members
  add column if not exists wallpaper_brightness smallint
  check (wallpaper_brightness between 20 and 140);