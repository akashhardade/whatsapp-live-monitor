-- Official WhatsApp Business Cloud API Groups archive

create table if not exists wa_groups (
  id bigserial primary key,
  group_id text not null unique,
  subject text,
  description text,
  invite_link text,
  join_approval_mode text,
  request_id text,
  status text not null default 'pending',
  participant_count int,
  phone_number_id text,
  payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists wa_groups_updated_idx on wa_groups (updated_at desc);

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
  field text,
  payload jsonb not null
);

create index if not exists webhook_events_received_idx
  on webhook_events (received_at desc);
