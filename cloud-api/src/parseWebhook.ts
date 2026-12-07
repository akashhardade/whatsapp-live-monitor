import type { UpsertMessageInput } from "./db.js";

type Json = Record<string, unknown>;

export type GroupEvent = {
  kind: "lifecycle" | "participants" | "settings" | "status";
  groupId: string;
  type?: string | null;
  subject?: string | null;
  description?: string | null;
  inviteLink?: string | null;
  joinApprovalMode?: string | null;
  requestId?: string | null;
  participantCount?: number | null;
  phoneNumberId?: string | null;
  payload: unknown;
};

function asObj(v: unknown): Json | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.length ? v : null;
}

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function extractBody(msg: Json): {
  body: string | null;
  mediaId: string | null;
  mimeType: string | null;
} {
  const type = str(msg.type) || "unknown";
  if (type === "text") {
    const text = asObj(msg.text);
    return { body: str(text?.body), mediaId: null, mimeType: null };
  }
  if (type === "button") {
    const button = asObj(msg.button);
    return { body: str(button?.text) || str(button?.payload), mediaId: null, mimeType: null };
  }
  if (type === "interactive") {
    const interactive = asObj(msg.interactive);
    const buttonReply = asObj(interactive?.button_reply);
    const listReply = asObj(interactive?.list_reply);
    return {
      body: str(buttonReply?.title) || str(listReply?.title) || JSON.stringify(interactive),
      mediaId: null,
      mimeType: null,
    };
  }
  if (type === "reaction") {
    const reaction = asObj(msg.reaction);
    return { body: str(reaction?.emoji), mediaId: null, mimeType: null };
  }
  const media = asObj(msg[type]);
  if (media) {
    return {
      body: str(media.caption) || str(media.filename) || `[${type}]`,
      mediaId: str(media.id),
      mimeType: str(media.mime_type),
    };
  }
  return { body: `[${type}]`, mediaId: null, mimeType: null };
}

function ts(raw: unknown): Date | null {
  const s = str(raw);
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return new Date(n * 1000);
}

function parseGroupField(
  field: string,
  value: Json,
): GroupEvent[] {
  const kind =
    field === "group_lifecycle_update"
      ? "lifecycle"
      : field === "group_participants_update"
        ? "participants"
        : field === "group_settings_update"
          ? "settings"
          : field === "group_status_update"
            ? "status"
            : null;
  if (!kind) return [];

  const metadata = asObj(value.metadata);
  const phoneNumberId = str(metadata?.phone_number_id);
  const groups = Array.isArray(value.groups) ? value.groups : [];
  const out: GroupEvent[] = [];

  for (const g of groups) {
    const group = asObj(g);
    if (!group) continue;
    const groupId = str(group.group_id);
    if (!groupId) continue;
    out.push({
      kind,
      groupId,
      type: str(group.type),
      subject: str(group.subject),
      description: str(group.description),
      inviteLink: str(group.invite_link),
      joinApprovalMode: str(group.join_approval_mode),
      requestId: str(group.request_id),
      participantCount: num(group.total_participant_count) ?? num(group.participant_count),
      phoneNumberId,
      payload: group,
    });
  }
  return out;
}

export type ParsedWebhook = {
  fields: string[];
  messages: UpsertMessageInput[];
  groupEvents: GroupEvent[];
};

/** Turn a Meta WhatsApp webhook body into DB upserts + group events. */
export function parseWebhook(payload: unknown): ParsedWebhook {
  const root = asObj(payload);
  if (!root) return { fields: [], messages: [], groupEvents: [] };

  const fields: string[] = [];
  const messages: UpsertMessageInput[] = [];
  const groupEvents: GroupEvent[] = [];
  const entries = Array.isArray(root.entry) ? root.entry : [];

  for (const entry of entries) {
    const e = asObj(entry);
    const changes = Array.isArray(e?.changes) ? e!.changes : [];
    for (const change of changes) {
      const ch = asObj(change);
      const field = str(ch?.field);
      if (!field) continue;
      fields.push(field);
      const value = asObj(ch?.value);
      if (!value) continue;

      if (field.startsWith("group_")) {
        groupEvents.push(...parseGroupField(field, value));
        continue;
      }
      if (field !== "messages") continue;

      const metadata = asObj(value.metadata);
      const phoneNumberId = str(metadata?.phone_number_id);
      const displayPhoneNumber = str(metadata?.display_phone_number);

      const contacts = Array.isArray(value.contacts) ? value.contacts : [];
      const contactByWa = new Map<string, string>();
      for (const c of contacts) {
        const contact = asObj(c);
        const waId = str(contact?.wa_id) || str(contact?.user_id);
        const profile = asObj(contact?.profile);
        const name = str(profile?.name);
        if (waId && name) contactByWa.set(waId, name);
      }

      const msgs = Array.isArray(value.messages) ? value.messages : [];
      for (const m of msgs) {
        const msg = asObj(m);
        if (!msg) continue;
        const from = str(msg.from) || str(msg.from_user_id) || "unknown";
        const groupId = str(msg.group_id);
        const chatKey = groupId ? `g:${groupId}` : from;
        const wamid = str(msg.id);
        if (!wamid) continue;
        const messageType = str(msg.type) || "unknown";
        const { body, mediaId, mimeType } = extractBody(msg);
        messages.push({
          wamid,
          waId: chatKey,
          contactName: groupId ? `Group ${groupId}` : contactByWa.get(from) ?? null,
          phoneNumberId,
          displayPhoneNumber,
          direction: "inbound",
          waFrom: from,
          waTo: displayPhoneNumber,
          messageType,
          body,
          mediaId,
          mimeType,
          status: null,
          payload: msg,
          waTimestamp: ts(msg.timestamp),
        });
      }

      const statuses = Array.isArray(value.statuses) ? value.statuses : [];
      for (const s of statuses) {
        const st = asObj(s);
        if (!st) continue;
        const wamid = str(st.id);
        const recipient =
          str(st.recipient_id) ||
          (str(st.recipient_type) === "group" ? str(st.recipient_participant_id) : null) ||
          "unknown";
        if (!wamid) continue;
        const groupRecipient =
          str(st.recipient_type) === "group" ? str((st as Json).group_id) : null;
        messages.push({
          wamid: `${wamid}:${str(st.status) || "status"}`,
          waId: groupRecipient ? `g:${groupRecipient}` : recipient,
          contactName: contactByWa.get(recipient) ?? null,
          phoneNumberId,
          displayPhoneNumber,
          direction: "status",
          waFrom: displayPhoneNumber,
          waTo: recipient,
          messageType: "status",
          body: null,
          mediaId: null,
          mimeType: null,
          status: str(st.status),
          payload: st,
          waTimestamp: ts(st.timestamp),
        });
      }
    }
  }

  return { fields, messages, groupEvents };
}
