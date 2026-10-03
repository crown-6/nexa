-- 014_reactions.sql (part c)
alter table public.message_reactions enable row level security;

create policy "Members read reactions"
  on public.message_reactions for select to authenticated
  using (
    public.is_member(conversation_id)
    and not public.i_blocked(user_id)
  );

create policy "Members react"
  on public.message_reactions for insert to authenticated
  with check (user_id = auth.uid() and public.is_member(conversation_id));

create policy "Users change own reaction"
  on public.message_reactions for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "Users remove own reaction"
  on public.message_reactions for delete to authenticated
  using (user_id = auth.uid());

alter publication supabase_realtime add table public.message_reactions;