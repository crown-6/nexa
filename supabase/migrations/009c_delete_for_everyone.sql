-- Nexa: make delete for everyone remove attachment rows, and restore the
-- empty-body check in the edit guard

-- message_attachments had no delete policy, so deleting a message for
-- everyone removed its files from storage but left the rows behind, and
-- other members could still read each file's name and size. A sender may
-- remove the attachment rows of their own messages once they are deleted.
create policy "Senders remove attachments of their deleted messages"
  on public.message_attachments for delete to authenticated
  using (
    exists (
      select 1 from public.messages m
      where m.id = message_attachments.message_id
        and m.sender_id = auth.uid()
        and m.deleted_at is not null
    )
  );

-- Same function as the live version, except attachment messages saved
-- with an empty body count as "no text" again, as 005 intended.
create or replace function public.guard_message_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id
     or new.conversation_id is distinct from old.conversation_id
     or new.sender_id is distinct from old.sender_id
     or new.created_at is distinct from old.created_at
     or new.reply_to_id is distinct from old.reply_to_id then
    raise exception 'Only the message text can be edited';
  end if;

  if new.deleted_at is distinct from old.deleted_at then
    if old.deleted_at is not null then
      raise exception 'A deleted message cannot be restored';
    end if;
    new.body := null;
    return new;
  end if;

  if new.body is not distinct from old.body then
    return new;
  end if;

  if old.deleted_at is not null then
    raise exception 'Cannot edit a deleted message';
  end if;

  if coalesce(btrim(old.body), '') = '' then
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
