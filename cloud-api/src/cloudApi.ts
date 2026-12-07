import { cloudConfigured, config } from "./config.js";

type Json = Record<string, unknown>;

function graphUrl(path: string): string {
  const clean = path.startsWith("/") ? path.slice(1) : path;
  return `https://graph.facebook.com/${config.graphApiVersion}/${clean}`;
}

async function graph<T = Json>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  if (!cloudConfigured()) {
    throw new Error("Set WHATSAPP_TOKEN and PHONE_NUMBER_ID in .env");
  }
  const res = await fetch(graphUrl(path), {
    method,
    headers: {
      Authorization: `Bearer ${config.whatsappToken}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = (data as Json)?.error as Json | undefined;
    const msg =
      (typeof err?.message === "string" && err.message) ||
      `Graph API ${res.status}: ${text.slice(0, 400)}`;
    throw new Error(msg);
  }
  return data as T;
}

export type CreateGroupInput = {
  subject: string;
  description?: string;
  joinApprovalMode?: "auto_approve" | "approval_required";
};

/** Create a Cloud API group. Group id + invite link arrive via group_lifecycle_update webhook. */
export async function createGroup(input: CreateGroupInput) {
  return graph("POST", `${config.phoneNumberId}/groups`, {
    messaging_product: "whatsapp",
    subject: input.subject,
    description: input.description || undefined,
    join_approval_mode: input.joinApprovalMode || "auto_approve",
  });
}

export type ListedGroup = {
  id: string;
  subject?: string;
  description?: string;
  join_approval_mode?: string;
  total_participant_count?: number;
  creation_timestamp?: string;
};

export async function listGroups(limit = 100): Promise<ListedGroup[]> {
  const data = await graph<{ data?: ListedGroup[] }>(
    "GET",
    `${config.phoneNumberId}/groups?limit=${Math.min(Math.max(limit, 1), 1024)}`,
  );
  return data.data ?? [];
}

export async function getGroupInfo(groupId: string) {
  const fields = [
    "subject",
    "description",
    "participants",
    "join_approval_mode",
    "suspended",
    "creation_timestamp",
    "total_participant_count",
  ].join(",");
  return graph("GET", `${encodeURIComponent(groupId)}?fields=${fields}`);
}

export async function getInviteLink(groupId: string): Promise<string | null> {
  const data = await graph<{ invite_link?: string }>(
    "GET",
    `${encodeURIComponent(groupId)}/invite_link`,
  );
  return data.invite_link ?? null;
}

export async function resetInviteLink(groupId: string): Promise<string | null> {
  const data = await graph<{ invite_link?: string }>(
    "POST",
    `${encodeURIComponent(groupId)}/invite_link`,
  );
  return data.invite_link ?? null;
}

export async function deleteGroup(groupId: string) {
  return graph("DELETE", encodeURIComponent(groupId));
}

/** Send a free-form text message into a Cloud API group. */
export async function sendGroupText(groupId: string, text: string) {
  return graph<{ messages?: Array<{ id: string }> }>(
    "POST",
    `${config.phoneNumberId}/messages`,
    {
      messaging_product: "whatsapp",
      recipient_type: "group",
      to: groupId,
      type: "text",
      text: { body: text },
    },
  );
}

/**
 * Send the Template Library group-invite utility template to a 1:1 recipient.
 * Meta replaces the group_id body param with the invite link on delivery.
 */
export async function sendGroupInviteTemplate(opts: {
  to: string;
  groupId: string;
  templateName?: string;
  language?: string;
}) {
  const phone = opts.to.replace(/\D/g, "");
  if (!phone) throw new Error("Recipient phone is required (E.164 digits)");
  return graph("POST", `${config.phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    to: phone,
    type: "template",
    template: {
      name: opts.templateName || config.groupInviteTemplate,
      language: { code: opts.language || config.groupInviteTemplateLang },
      components: [
        {
          type: "body",
          parameters: [{ type: "group_id", group_id: opts.groupId }],
        },
      ],
    },
  });
}

/** Fallback: send the raw invite URL as free-form text (only works inside the 24h customer-care window). */
export async function sendInviteLinkText(to: string, inviteLink: string, subject: string) {
  const phone = to.replace(/\D/g, "");
  if (!phone) throw new Error("Recipient phone is required (E.164 digits)");
  return graph("POST", `${config.phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    to: phone,
    type: "text",
    text: {
      body: `Join "${subject}" on WhatsApp: ${inviteLink}`,
      preview_url: true,
    },
  });
}

export async function markGroupMessageRead(messageId: string) {
  return graph("POST", `${config.phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    status: "read",
    message_id: messageId,
  });
}
