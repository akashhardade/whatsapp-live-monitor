import path from "node:path";
import { fileURLToPath } from "node:url";
import { Boom } from "@hapi/boom";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  extractMessageContent,
  fetchLatestWaWebVersion,
  getContentType,
  isJidBroadcast,
  isJidGroup,
  isJidStatusBroadcast,
  makeCacheableSignalKeyStore,
  type WAMessage,
  type WASocket,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import pino from "pino";
import QRCode from "qrcode";
import qrcodeTerminal from "qrcode-terminal";
import {
  isBackupEnabled,
  logWebhook,
  touchConversation,
  upsertMessage,
  type UpsertMessageInput,
} from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AUTH_DIR = path.join(__dirname, "..", "auth");

export type WaConnectionStatus = {
  status: "idle" | "connecting" | "qr" | "open" | "close";
  qrDataUrl: string | null;
  lastError: string | null;
  user: { id: string; name?: string } | null;
};

type GroupInfo = { id: string; subject: string; participants: number };

let sock: WASocket | null = null;
let starting = false;
let reconnectTimer: NodeJS.Timeout | null = null;

const state: WaConnectionStatus = {
  status: "idle",
  qrDataUrl: null,
  lastError: null,
  user: null,
};

function disconnectStatusCode(err: unknown): number | undefined {
  if (err instanceof Boom) return err.output?.statusCode;
  if (err && typeof err === "object" && "output" in err) {
    const output = (err as { output?: { statusCode?: number } }).output;
    return output?.statusCode;
  }
  return undefined;
}

function messageText(msg: WAMessage): { type: string; body: string | null } {
  const content =
    extractMessageContent(msg.message ?? undefined) || msg.message || undefined;
  if (!content) return { type: "unknown", body: null };
  const type = getContentType(content) || "unknown";

  if (content.conversation) {
    return { type: "text", body: content.conversation };
  }
  if (content.extendedTextMessage?.text) {
    return { type: "text", body: content.extendedTextMessage.text };
  }
  if (content.imageMessage) {
    return {
      type: "image",
      body: content.imageMessage.caption || "[image]",
    };
  }
  if (content.videoMessage) {
    return {
      type: "video",
      body: content.videoMessage.caption || "[video]",
    };
  }
  if (content.audioMessage) {
    return {
      type: content.audioMessage.ptt ? "ptt" : "audio",
      body: "[audio]",
    };
  }
  if (content.documentMessage) {
    return {
      type: "document",
      body:
        content.documentMessage.fileName ||
        content.documentMessage.caption ||
        "[document]",
    };
  }
  if (content.stickerMessage) return { type: "sticker", body: "[sticker]" };
  if (content.contactMessage?.displayName) {
    return { type: "contact", body: content.contactMessage.displayName };
  }
  if (content.locationMessage) {
    return {
      type: "location",
      body: `${content.locationMessage.degreesLatitude},${content.locationMessage.degreesLongitude}`,
    };
  }
  if (content.buttonsResponseMessage?.selectedDisplayText) {
    return {
      type: "button",
      body: content.buttonsResponseMessage.selectedDisplayText,
    };
  }
  if (content.listResponseMessage?.title) {
    return { type: "list", body: content.listResponseMessage.title };
  }
  if (content.reactionMessage?.text) {
    return { type: "reaction", body: content.reactionMessage.text };
  }
  return { type: String(type), body: `[${type}]` };
}

async function handleCommands(remoteJid: string, text: string): Promise<void> {
  if (!sock) return;
  const cmd = text.trim().toLowerCase();

  if (cmd === "hi") {
    await sock.sendMessage(remoteJid, {
      text: "Hello! How can I help you today?",
    });
    return;
  }
  if (cmd === "!help") {
    await sock.sendMessage(remoteJid, {
      text: "Available commands:\n- !help\n- !time\n- !about",
    });
    return;
  }
  if (cmd === "!time") {
    await sock.sendMessage(remoteJid, {
      text: `Current time: ${new Date().toLocaleTimeString()}`,
    });
    return;
  }
  if (cmd === "!about") {
    await sock.sendMessage(remoteJid, {
      text: "WhatsApp Live Backup bot (Baileys). Select groups in the web UI to archive live messages.",
    });
  }
}

async function persistMessage(msg: WAMessage): Promise<void> {
  const remoteJid = msg.key.remoteJid;
  if (!remoteJid || isJidStatusBroadcast(remoteJid) || isJidBroadcast(remoteJid)) {
    return;
  }

  const id = msg.key.id;
  if (!id) return;

  const group = isJidGroup(remoteJid);
  const participant =
    msg.key.participant ||
    (typeof msg.participant === "string" ? msg.participant : null) ||
    remoteJid;
  const { type, body } = messageText(msg);
  const ts =
    typeof msg.messageTimestamp === "number"
      ? new Date(msg.messageTimestamp * 1000)
      : typeof msg.messageTimestamp === "object" &&
          msg.messageTimestamp &&
          "low" in msg.messageTimestamp
        ? new Date(Number(msg.messageTimestamp) * 1000)
        : new Date();

  const pushName = msg.pushName || null;
  const row: UpsertMessageInput = {
    wamid: `${remoteJid}:${id}`,
    waId: remoteJid,
    contactName: group ? remoteJid : pushName,
    phoneNumberId: "baileys",
    displayPhoneNumber: state.user?.id || null,
    direction: msg.key.fromMe ? "outbound" : "inbound",
    waFrom: msg.key.fromMe ? state.user?.id || "me" : participant,
    waTo: remoteJid,
    messageType: type,
    body,
    mediaId: null,
    mimeType: null,
    status: null,
    payload: msg,
    waTimestamp: ts,
  };

  await logWebhook({ source: "baileys", message: msg });

  if (await isBackupEnabled(remoteJid)) {
    await upsertMessage(row);
    console.log(`Backed up ${type} from ${remoteJid}`);
  } else {
    await touchConversation({
      waId: remoteJid,
      contactName: group ? `Group ${remoteJid}` : pushName,
      phoneNumberId: "baileys",
      displayPhoneNumber: state.user?.id || null,
      waTimestamp: ts,
    });
  }

  // Article-style auto replies for direct chats only (not groups / not fromMe).
  if (!msg.key.fromMe && !group && body) {
    await handleCommands(remoteJid, body);
  }
}

export function getWaStatus(): WaConnectionStatus {
  return { ...state };
}

export function getSocket(): WASocket | null {
  return sock;
}

export async function listJoinedGroups(): Promise<GroupInfo[]> {
  if (!sock || state.status !== "open") return [];
  const groups = await sock.groupFetchAllParticipating();
  return Object.values(groups).map((g) => ({
    id: g.id,
    subject: g.subject || g.id,
    participants: g.participants?.length || 0,
  }));
}

export async function sendText(jid: string, text: string): Promise<void> {
  if (!sock || state.status !== "open") {
    throw new Error("WhatsApp is not connected");
  }
  await sock.sendMessage(jid, { text });
}

export async function sendImage(
  jid: string,
  image: Buffer,
  caption?: string,
): Promise<void> {
  if (!sock || state.status !== "open") {
    throw new Error("WhatsApp is not connected");
  }
  await sock.sendMessage(jid, { image, caption });
}

export async function downloadMessageMedia(msg: WAMessage): Promise<Buffer> {
  if (!sock) throw new Error("WhatsApp is not connected");
  const buffer = await downloadMediaMessage(
    msg,
    "buffer",
    {},
    {
      logger: pino({ level: "silent" }),
      reuploadRequest: sock.updateMediaMessage,
    },
  );
  return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer as ArrayBuffer);
}

function scheduleReconnect(delayMs = 5000): void {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void startBaileys();
  }, delayMs);
}

export async function startBaileys(): Promise<void> {
  if (starting) return;
  starting = true;
  state.status = "connecting";
  state.lastError = null;

  try {
    const logger = pino({ level: "silent" });
    const { state: authState, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    // Fixed vs article: fetchLatestBaileysVersion often causes Connection Failure
    // before QR; use current WhatsApp Web version instead.
    const { version, isLatest } = await fetchLatestWaWebVersion();
    console.log(`WhatsApp Web version ${version.join(".")} (latest=${isLatest})`);

    // Fixed vs article: do NOT use deprecated printQRInTerminal.
    const next = makeWASocket({
      version,
      auth: {
        creds: authState.creds,
        keys: makeCacheableSignalKeyStore(authState.keys, logger),
      },
      logger,
      browser: Browsers.macOS("Chrome"),
      syncFullHistory: false,
      markOnlineOnConnect: false,
      generateHighQualityLinkPreview: false,
      getMessage: async () => undefined,
    });

    sock = next;

    next.ev.on("creds.update", saveCreds);

    next.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        state.status = "qr";
        state.qrDataUrl = await QRCode.toDataURL(qr, { margin: 1, width: 320 });
        // Terminal QR for local/dev (article intent, without deprecated option).
        qrcodeTerminal.generate(qr, { small: true });
        console.log("Scan the QR code with WhatsApp → Linked devices");
      }

      if (connection === "close") {
        state.status = "close";
        state.qrDataUrl = null;
        state.user = null;
        const code = disconnectStatusCode(lastDisconnect?.error);
        const shouldReconnect = code !== DisconnectReason.loggedOut;
        state.lastError = lastDisconnect?.error
          ? String(lastDisconnect.error)
          : `closed (${code ?? "unknown"})`;
        console.log("WhatsApp connection closed:", state.lastError);

        sock = null;
        if (shouldReconnect) {
          scheduleReconnect(code === DisconnectReason.restartRequired ? 1000 : 5000);
        } else {
          console.log("Logged out. Delete ./auth and scan QR again.");
        }
      } else if (connection === "open") {
        state.status = "open";
        state.qrDataUrl = null;
        state.lastError = null;
        const id = next.user?.id || "";
        state.user = {
          id,
          name: next.user?.name,
        };
        console.log("Connected to WhatsApp!", id);
      }
    });

    // Fixed vs article: handle every message in the batch, not only messages[0],
    // and support extendedTextMessage / media captions (not only conversation).
    next.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify" && type !== "append") return;
      for (const msg of messages) {
        try {
          if (!msg.message) continue;
          await persistMessage(msg);
        } catch (e) {
          console.error("Failed to process message", e);
        }
      }
    });
  } catch (e) {
    state.status = "close";
    state.lastError = String(e);
    console.error("Baileys start failed", e);
    scheduleReconnect();
  } finally {
    starting = false;
  }
}
