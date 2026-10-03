-- Nexa: editing messages

create or replace function public.guard_message_edit()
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