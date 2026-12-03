import type { UpsertMessageInput } from "./db.js";

type Json = Record<string, unknown>;

function asObj(v: unknown): Json | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.length ? v : null;
}

function extractBody(msg: Json): { body: string | null; mediaId: string | null; mimeType: string | null } {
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

/** Turn a Meta WhatsApp webhook body into DB upserts. */
export function parseWebhook(payload: unknown): UpsertMessageInput[] {
  const root = asObj(payload);
  if (!root) return [];
  const out: UpsertMessageInput[] = [];
  const entries = Array.isArray(root.entry) ? root.entry : [];

  for (const entry of entries) {
    const e = asObj(entry);
    const changes = Array.isArray(e?.changes) ? e!.changes : [];
    for (const change of changes) {
      const ch = asObj(change);
      if (str(ch?.field) !== "messages") continue;
      const value = asObj(ch?.value);
      if (!value) continue;

      const metadata = asObj(value.metadata);
      const phoneNumberId = str(metadata?.phone_number_id);
      const displayPhoneNumber = str(metadata?.display_phone_number);

      const contacts = Array.isArray(value.contacts) ? value.contacts : [];
      const contactByWa = new Map<string, string>();
      for (const c of contacts) {
        const contact = asObj(c);
        const waId = str(contact?.wa_id);
        const profile = asObj(contact?.profile);
        const name = str(profile?.name);
        if (waId && name) contactByWa.set(waId, name);
      }

      const messages = Array.isArray(value.messages) ? value.messages : [];
      for (const m of messages) {
        const msg = asObj(m);
        if (!msg) continue;
        const from = str(msg.from) || str(msg.from_user_id) || "unknown";
        const groupId = str(msg.group_id);
        const chatKey = groupId ? `g:${groupId}` : from;
        const wamid = str(msg.id);
        if (!wamid) continue;
        const messageType = str(msg.type) || "unknown";
        const { body, mediaId, mimeType } = extractBody(msg);
        out.push({
          wamid,
          waId: chatKey,
          contactName: groupId
            ? `Group ${groupId}`
            : contactByWa.get(from) ?? null,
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
        const recipient = str(st.recipient_id) || "unknown";
        if (!wamid) continue;
        out.push({
          wamid: `${wamid}:${str(st.status) || "status"}`,
          waId: recipient,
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

  return out;
}
