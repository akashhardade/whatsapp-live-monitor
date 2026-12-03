-- Live WhatsApp Business Cloud API archive

create table if not exists conversations (
  id bigserial primary key,
  wa_id text not null,
  contact_name text,
  phone_number_id text,
  display_phone_number text,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  unique (wa_id, phone_number_id)
);

create table if not exists messages (
  id bigserial primary key,
  wamid text not null unique,
  conversation_id bigint not null references conversations (id) on delete cascade,
  direction text not null check (direction in ('inbound', 'outbound', 'status')),
  wa_from text,
  wa_to text,
  message_type text not null,
  body text,
  media_id text,
  mime_type text,
  status text,
  payload jsonb not null,
  wa_timestamp timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists messages_conversation_created_idx
  on messages (conversation_id, created_at desc);

create index if not exists messages_created_idx
  on messages (created_at desc);

create table if not exists webhook_events (
  id bigserial primary key,
  received_at timestamptz not null default now(),
  payload jsonb not null
);

-- Chats / groups selected for live backup after login
create table if not exists backup_targets (
  id bigserial primary key,
  target_key text not null unique,
  label text,
  kind text not null default 'chat' check (kind in ('chat', 'group')),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists backup_targets_enabled_idx
  on backup_targets (enabled);
