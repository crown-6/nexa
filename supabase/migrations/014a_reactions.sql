-- 014_reactions.sql (part a)
create table if not exists public.message_reactions (
  message_id      uuid not null references public.messages(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  emoji           text not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  primary key (message_id, user_id),
  constraint emoji_length check (char_length(emoji) between 1 and 16)
);

create index if not exists messages_reply_to_idx
  on public.messages (reply_to_id) where reply_to_id is not null;