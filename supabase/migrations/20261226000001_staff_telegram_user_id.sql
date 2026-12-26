-- Add Telegram user ID support on staff and chat_id on messages for M2 Telegram channel.
alter table public.staff
  add column if not exists telegram_user_id text unique;

create index if not exists idx_staff_telegram_user_id
  on public.staff (telegram_user_id)
  where telegram_user_id is not null;

alter table public.messages
  add column if not exists chat_id text;
