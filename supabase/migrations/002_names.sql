-- Nexa: split display name into first and last name

alter table public.profiles
  add column first_name text,
  add column last_name text;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  v_first text := coalesce(new.raw_user_meta_data->>'first_name', '');
  v_last  text := coalesce(new.raw_user_meta_data->>'last_name', '');
begin
  insert into public.profiles (id, username, display_name, first_name, last_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'username', 'user_' || substr(new.id::text, 1, 8)),
    coalesce(nullif(trim(v_first || ' ' || v_last), ''), 'New user'),
    nullif(v_first, ''),
    nullif(v_last, '')
  );
  return new;
end;
$$;
