-- Nexa: close access holes found while recording the live schema

-- public_profiles runs with its owner's rights, so RLS on profiles does
-- not apply through it. Supabase's default grants gave anon and
-- authenticated every privilege on it, so anyone holding the public anon
-- key could read every profile while signed out, and the view is simple
-- enough to be writable. Signed-in users may read it, nothing more.
revoke all on public.public_profiles from anon, authenticated;
grant select on public.public_profiles to authenticated;

-- conversation_overview already respects RLS, but give it the same grants.
revoke all on public.conversation_overview from anon, authenticated;
grant select on public.conversation_overview to authenticated;

-- The old policy let any user add themselves to any conversation whose id
-- they knew, and then read its messages. Only the creator adds members now.
-- start_direct_conversation is security definer, so it is unaffected.
drop policy "Creator or self can add members" on public.conversation_members;

create policy "Creator adds members"
  on public.conversation_members for insert to authenticated
  with check (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id and c.created_by = auth.uid()
    )
  );

-- Attachment messages are saved with an empty body, not null, so the
-- edit guard has to treat both as "no text". Only that check changes.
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

-- sendAttachment removes its placeholder message when the attachment
-- insert fails, but messages had no delete policy, so the delete did
-- nothing and an empty bubble stayed in the chat. Senders may remove
-- their own empty messages that carry no attachment.
create policy "Senders remove their own empty messages"
  on public.messages for delete to authenticated
  using (
    sender_id = auth.uid()
    and coalesce(btrim(body), '') = ''
    and not exists (
      select 1 from public.message_attachments a
      where a.message_id = messages.id
    )
  );
