-- 014_reactions.sql (part b)
-- conversation_id is filled from the message itself, so a client cannot
-- claim a reaction belongs to a conversation it does not.
create or replace function public.set_reaction_conversation()
returns trigger language plpgsql security definer set search_path = '' as $fn$
begin
  select m.conversation_id into new.conversation_id
  from public.messages m
  where m.id = new.message_id;

  if new.conversation_id is null then
    raise exception 'Message not found';
  end if;

  new.updated_at := now();
  return new;
end;
$fn$;

drop trigger if exists set_reaction_conversation on public.message_reactions;
create trigger set_reaction_conversation
  before insert or update on public.message_reactions
  for each row execute function public.set_reaction_conversation();

-- Deleting a message for everyone is a soft delete, so cascade will not
-- fire. Clear its reactions explicitly.
create or replace function public.clear_reactions_on_delete()
returns trigger language plpgsql security definer set search_path = '' as $fn$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    delete from public.message_reactions where message_id = new.id;
  end if;
  return new;
end;
$fn$;

drop trigger if exists clear_reactions_on_delete on public.messages;
create trigger clear_reactions_on_delete
  after update on public.messages
  for each row execute function public.clear_reactions_on_delete();