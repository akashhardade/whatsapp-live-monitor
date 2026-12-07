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

export async function logWebhook(field: string | null, payload: unknown): Promise<void> {
  await pool.query(
    `insert into webhook_events (field, payload) values ($1, $2::jsonb)`,
    [field, JSON.stringify(payload)],
  );
}

export async function upsertGroup(input: {
  groupId: string;
  subject?: string | null;
  description?: string | null;
  inviteLink?: string | null;
  joinApprovalMode?: string | null;
  requestId?: string | null;
  status?: string | null;
  participantCount?: number | null;
  phoneNumberId?: string | null;
  payload?: unknown;
}) {
  const { rows } = await pool.query(
    `insert into wa_groups (
       group_id, subject, description, invite_link, join_approval_mode,
       request_id, status, participant_count, phone_number_id, payload, updated_at
     ) values ($1,$2,$3,$4,$5,$6,coalesce($7,'active'),$8,$9,$10::jsonb, now())
     on conflict (group_id) do update set
       subject = coalesce(excluded.subject, wa_groups.subject),
       description = coalesce(excluded.description, wa_groups.description),
       invite_link = coalesce(excluded.invite_link, wa_groups.invite_link),
       join_approval_mode = coalesce(excluded.join_approval_mode, wa_groups.join_approval_mode),
       request_id = coalesce(excluded.request_id, wa_groups.request_id),
       status = coalesce(excluded.status, wa_groups.status),
       participant_count = coalesce(excluded.participant_count, wa_groups.participant_count),
       phone_number_id = coalesce(excluded.phone_number_id, wa_groups.phone_number_id),
       payload = coalesce(excluded.payload, wa_groups.payload),
       updated_at = now()
     returning *`,
    [
      input.groupId,
      input.subject ?? null,
      input.description ?? null,
      input.inviteLink ?? null,
      input.joinApprovalMode ?? null,
      input.requestId ?? null,
      input.status ?? null,
      input.participantCount ?? null,
      input.phoneNumberId ?? null,
      input.payload ? JSON.stringify(input.payload) : null,
    ],
  );
  return rows[0];
}

export async function markGroupDeleted(groupId: string) {
  await pool.query(
    `update wa_groups set status = 'deleted', updated_at = now() where group_id = $1`,
    [groupId],
  );
}

export async function listStoredGroups() {
  const { rows } = await pool.query(
    `select
       g.*,
       (select count(*)::int from messages m
          join conversations c on c.id = m.conversation_id
          where c.wa_id = 'g:' || g.group_id and m.direction <> 'status') as message_count,
       (select max(coalesce(m.wa_timestamp, m.created_at)) from messages m
          join conversations c on c.id = m.conversation_id
          where c.wa_id = 'g:' || g.group_id and m.direction <> 'status') as last_at
     from wa_groups g
     where g.status <> 'deleted'
     order by g.updated_at desc`,
  );
  return rows;
}

export async function getStoredGroup(groupId: string) {
  const { rows } = await pool.query(
    `select * from wa_groups where group_id = $1 limit 1`,
    [groupId],
  );
  return rows[0] ?? null;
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
         media_id = coalesce(excluded.media_id, messages.media_id),
         mime_type = coalesce(excluded.mime_type, messages.mime_type),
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

export async function listGroupMessages(groupKey: string, limit = 1000) {
  const { rows } = await pool.query(
    `select * from (
       select m.wamid, coalesce(m.wa_timestamp, m.created_at) as at, m.direction,
              m.message_type, m.body, coalesce(m.wa_from, '') as sender,
              coalesce(m.payload->>'pushName', m.payload->'contacts'->0->'profile'->>'name', '') as push_name,
              m.media_id, m.mime_type
       from messages m
       join conversations c on c.id = m.conversation_id
       where c.wa_id = $1 and m.direction <> 'status'
       order by coalesce(m.wa_timestamp, m.created_at) desc
       limit $2
     ) recent
     order by at asc`,
    [groupKey, limit],
  );
  return rows;
}

export async function listRecent(limit = 100) {
  const { rows } = await pool.query(
    `select
       m.id, m.wamid, m.direction, m.message_type, m.body, m.status,
       m.wa_from, m.wa_timestamp, m.created_at, c.wa_id, c.contact_name
     from messages m
     join conversations c on c.id = m.conversation_id
     where m.direction <> 'status'
     order by coalesce(m.wa_timestamp, m.created_at) desc
     limit $1`,
    [limit],
  );
  return rows;
}

export async function getFeedSignatures(
  groupKey: string | null,
): Promise<{ sig: string; gsig: string }> {
  const all = await pool.query<{ s: string }>(
    `select count(*)::text || ':' || coalesce(max(id), 0)::text as s
     from messages where direction <> 'status'`,
  );
  let gsig = "";
  if (groupKey) {
    const grp = await pool.query<{ s: string }>(
      `select count(*)::text || ':' || coalesce(max(m.id), 0)::text as s
       from messages m join conversations c on c.id = m.conversation_id
       where c.wa_id = $1 and m.direction <> 'status'`,
      [groupKey],
    );
    gsig = grp.rows[0].s;
  }
  return { sig: all.rows[0].s, gsig };
}
