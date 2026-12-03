import pg from "pg";
import { config } from "./config.js";

const { Pool } = pg;

export const pool = new Pool({ connectionString: config.databaseUrl });

export type UpsertMessageInput = {
  wamid: string;
  waId: string;
  contactName?: string | null;
  phoneNumberId?: string | null;
  displayPhoneNumber?: string | null;
  direction: "inbound" | "outbound" | "status";
  waFrom?: string | null;
  waTo?: string | null;
  messageType: string;
  body?: string | null;
  mediaId?: string | null;
  mimeType?: string | null;
  status?: string | null;
  payload: unknown;
  waTimestamp?: Date | null;
};

export async function logWebhook(payload: unknown): Promise<void> {
  await pool.query(
    `insert into webhook_events (payload) values ($1::jsonb)`,
    [JSON.stringify(payload)],
  );
}

/** Remember a chat/group so it can be selected for backup, without storing the message. */
export async function touchConversation(input: {
  waId: string;
  contactName?: string | null;
  phoneNumberId?: string | null;
  displayPhoneNumber?: string | null;
  waTimestamp?: Date | null;
}): Promise<void> {
  await pool.query(
    `insert into conversations (wa_id, contact_name, phone_number_id, display_phone_number, last_message_at)
     values ($1, $2, $3, $4, coalesce($5, now()))
     on conflict (wa_id, phone_number_id) do update set
       contact_name = coalesce(excluded.contact_name, conversations.contact_name),
       display_phone_number = coalesce(excluded.display_phone_number, conversations.display_phone_number),
       last_message_at = greatest(conversations.last_message_at, excluded.last_message_at)`,
    [
      input.waId,
      input.contactName ?? null,
      input.phoneNumberId ?? "",
      input.displayPhoneNumber ?? null,
      input.waTimestamp ?? null,
    ],
  );
}

export async function upsertMessage(input: UpsertMessageInput): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const conv = await client.query<{ id: string }>(
      `insert into conversations (wa_id, contact_name, phone_number_id, display_phone_number, last_message_at)
       values ($1, $2, $3, $4, coalesce($5, now()))
       on conflict (wa_id, phone_number_id) do update set
         contact_name = coalesce(excluded.contact_name, conversations.contact_name),
         display_phone_number = coalesce(excluded.display_phone_number, conversations.display_phone_number),
         last_message_at = greatest(conversations.last_message_at, excluded.last_message_at)
       returning id`,
      [
        input.waId,
        input.contactName ?? null,
        input.phoneNumberId ?? "",
        input.displayPhoneNumber ?? null,
        input.waTimestamp ?? null,
      ],
    );
    const conversationId = conv.rows[0].id;

    await client.query(
      `insert into messages (
         wamid, conversation_id, direction, wa_from, wa_to, message_type,
         body, media_id, mime_type, status, payload, wa_timestamp
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12)
       on conflict (wamid) do update set
         status = coalesce(excluded.status, messages.status),
         body = coalesce(excluded.body, messages.body),
         payload = excluded.payload`,
      [
        input.wamid,
        conversationId,
        input.direction,
        input.waFrom ?? null,
        input.waTo ?? null,
        input.messageType,
        input.body ?? null,
        input.mediaId ?? null,
        input.mimeType ?? null,
        input.status ?? null,
        JSON.stringify(input.payload),
        input.waTimestamp ?? null,
      ],
    );
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}

export async function listRecent(limit = 100) {
  const { rows } = await pool.query(
    `select
       m.id,
       m.wamid,
       m.direction,
       m.message_type,
       m.body,
       m.status,
       m.wa_from,
       m.wa_timestamp,
       m.created_at,
       c.wa_id,
       c.contact_name
     from messages m
     join conversations c on c.id = m.conversation_id
     where m.direction <> 'status'
     order by coalesce(m.wa_timestamp, m.created_at) desc
     limit $1`,
    [limit],
  );
  return rows;
}

export async function listConversations() {
  const { rows } = await pool.query(
    `select id, wa_id, contact_name, last_message_at,
            (select count(*)::int from messages m where m.conversation_id = conversations.id and m.direction <> 'status') as message_count
     from conversations
     order by last_message_at desc nulls last`,
  );
  return rows;
}

export async function listBackupTargets() {
  const { rows } = await pool.query(
    `select id, target_key, label, kind, enabled, created_at
     from backup_targets
     order by enabled desc, created_at desc`,
  );
  return rows;
}

export async function listSelectableGroups() {
  const { rows } = await pool.query(
    `select
       c.wa_id as target_key,
       coalesce(c.contact_name, c.wa_id) as label,
       case when c.wa_id like 'g:%' or c.wa_id ~ '^[0-9]+-[0-9]+@g\\.us$' then 'group' else 'chat' end as kind,
       c.last_message_at,
       (select count(*)::int from messages m where m.conversation_id = c.id and m.direction <> 'status') as message_count,
       exists(
         select 1 from backup_targets t
         where t.target_key = c.wa_id and t.enabled = true
       ) as selected
     from conversations c
     order by c.last_message_at desc nulls last`,
  );
  return rows;
}

export async function upsertBackupTarget(input: {
  targetKey: string;
  label?: string | null;
  kind?: "chat" | "group";
  enabled?: boolean;
}) {
  const { rows } = await pool.query(
    `insert into backup_targets (target_key, label, kind, enabled)
     values ($1, $2, $3, coalesce($4, true))
     on conflict (target_key) do update set
       label = coalesce(excluded.label, backup_targets.label),
       kind = excluded.kind,
       enabled = coalesce(excluded.enabled, backup_targets.enabled)
     returning *`,
    [
      input.targetKey.trim(),
      input.label?.trim() || null,
      input.kind || "chat",
      input.enabled ?? true,
    ],
  );
  return rows[0];
}

export async function setBackupTargetEnabled(targetKey: string, enabled: boolean) {
  const { rows } = await pool.query(
    `update backup_targets set enabled = $2
     where target_key = $1
     returning *`,
    [targetKey, enabled],
  );
  return rows[0] ?? null;
}

export async function isBackupEnabled(targetKey: string): Promise<boolean> {
  const { rows } = await pool.query<{ enabled: boolean }>(
    `select enabled from backup_targets where target_key = $1 limit 1`,
    [targetKey],
  );
  return Boolean(rows[0]?.enabled);
}

export async function listBackedUpData(limit = 500) {
  const { rows } = await pool.query(
    `select
       coalesce(m.wa_timestamp, m.created_at) as at,
       c.wa_id as group_key,
       coalesce(t.label, c.contact_name, c.wa_id) as group_label,
       coalesce(m.wa_from, c.wa_id) as sender,
       m.direction,
       m.message_type,
       m.body
     from messages m
     join conversations c on c.id = m.conversation_id
     join backup_targets t on t.target_key = c.wa_id and t.enabled = true
     where m.direction <> 'status'
     order by coalesce(m.wa_timestamp, m.created_at) desc
     limit $1`,
    [limit],
  );
  return rows;
}

/** Oldest stored Baileys message in a chat, used as the anchor for history backfill. */
export async function getBackfillAnchor(
  waId: string,
): Promise<{ id: string; fromMe: boolean; tsMs: number } | null> {
  const { rows } = await pool.query<{ wamid: string; direction: string; at: Date }>(
    `select m.wamid, m.direction, coalesce(m.wa_timestamp, m.created_at) as at
     from messages m
     join conversations c on c.id = m.conversation_id
     where c.wa_id = $1 and m.direction in ('inbound', 'outbound')
     order by coalesce(m.wa_timestamp, m.created_at) asc
     limit 1`,
    [waId],
  );
  const row = rows[0];
  const prefix = `${waId}:`;
  if (!row || !row.wamid.startsWith(prefix)) return null;
  return {
    id: row.wamid.slice(prefix.length),
    fromMe: row.direction === "outbound",
    tsMs: new Date(row.at).getTime(),
  };
}

/** Enabled backup groups with message stats, for the dashboard sidebar. */
export async function listBackupGroups() {
  const { rows } = await pool.query(
    `select
       t.target_key as key,
       coalesce(t.label, t.target_key) as label,
       t.kind,
       (select count(*)::int from messages m
          join conversations c on c.id = m.conversation_id
          where c.wa_id = t.target_key and m.direction <> 'status') as message_count,
       (select max(coalesce(m.wa_timestamp, m.created_at)) from messages m
          join conversations c on c.id = m.conversation_id
          where c.wa_id = t.target_key and m.direction <> 'status') as last_at
     from backup_targets t
     where t.enabled = true
     order by coalesce(t.label, t.target_key) asc`,
  );
  return rows;
}

/** Latest N messages of one group, returned oldest-first for chat display. */
export async function listGroupMessages(waId: string, limit = 1000) {
  const { rows } = await pool.query(
    `select * from (
       select m.wamid, coalesce(m.wa_timestamp, m.created_at) as at, m.direction,
              m.message_type, m.body, coalesce(m.wa_from, '') as sender
       from messages m
       join conversations c on c.id = m.conversation_id
       where c.wa_id = $1 and m.direction <> 'status'
       order by coalesce(m.wa_timestamp, m.created_at) desc
       limit $2
     ) recent
     order by at asc`,
    [waId, limit],
  );
  return rows;
}

export async function getUserData(waId: string) {
  const normalized = waId.replace(/\D/g, "") || waId.trim();
  const { rows: conversations } = await pool.query(
    `select
       id,
       wa_id,
       contact_name,
       phone_number_id,
       display_phone_number,
       last_message_at,
       created_at,
       (select count(*)::int from messages m where m.conversation_id = conversations.id and m.direction <> 'status') as message_count
     from conversations
     where wa_id = $1 or regexp_replace(wa_id, '\\D', '', 'g') = $2
     order by last_message_at desc nulls last`,
    [waId.trim(), normalized],
  );

  if (!conversations.length) {
    return null;
  }

  const conversationIds = conversations.map((c) => c.id);
  const { rows: messages } = await pool.query(
    `select
       m.id,
       m.wamid,
       m.conversation_id,
       m.direction,
       m.message_type,
       m.body,
       m.status,
       m.wa_from,
       m.wa_to,
       m.media_id,
       m.mime_type,
       m.wa_timestamp,
       m.created_at
     from messages m
     where m.conversation_id = any($1::bigint[])
       and m.direction <> 'status'
     order by coalesce(m.wa_timestamp, m.created_at) desc
     limit 100`,
    [conversationIds],
  );

  const primary = conversations[0];
  return {
    wa_id: primary.wa_id,
    contact_name: primary.contact_name,
    phone_number_id: primary.phone_number_id,
    display_phone_number: primary.display_phone_number,
    first_seen_at: primary.created_at,
    last_message_at: primary.last_message_at,
    message_count: conversations.reduce(
      (sum, c) => sum + Number(c.message_count || 0),
      0,
    ),
    conversations,
    messages,
  };
}
