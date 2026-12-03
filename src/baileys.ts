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
  proto,
  toNumber,
  type WAMessage,
  type WASocket,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import pino from "pino";
import QRCode from "qrcode";
import qrcodeTerminal from "qrcode-terminal";
import { config } from "./config.js";
import {
  getBackfillAnchor,
  getMessageMedia,
  isBackupEnabled,
  logWebhook,
  touchConversation,
  upsertMessage,
  type UpsertMessageInput,
} from "./db.js";
import { baseMime, extFor, saveMediaFile } from "./media.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AUTH_DIR = path.join(__dirname, "..", "auth");

const BACKFILL_BATCH_SIZE = 50;
const BACKFILL_MAX_BATCHES = 100;
const BACKFILL_FETCH_TIMEOUT_MS = 60_000;

export type WaConnectionStatus = {
  status: "idle" | "connecting" | "qr" | "open" | "close";
  qrDataUrl: string | null;
  lastError: string | null;
  user: { id: string; name?: string } | null;
};

export type BackfillStatus = {
  state: "running" | "done" | "error";
  fetched: number;
  saved: number;
  batches: number;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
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

const backfills = new Map<string, BackfillStatus>();
let backfillRunning = false;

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
    return { type: "image", body: content.imageMessage.caption || "[image]" };
  }
  if (content.videoMessage) {
    return { type: "video", body: content.videoMessage.caption || "[video]" };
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

/** Convert a Baileys message into the row shape stored in Postgres. */
function buildRow(msg: WAMessage): UpsertMessageInput | null {
  const remoteJid = msg.key.remoteJid;
  if (!remoteJid || isJidStatusBroadcast(remoteJid) || isJidBroadcast(remoteJid)) {
    return null;
  }
  const id = msg.key.id;
  if (!id || !msg.message) return null;

  const group = isJidGroup(remoteJid);
  const participant = msg.key.participant || remoteJid;
  const { type, body } = messageText(msg);
  const tsMs = toNumber(msg.messageTimestamp) * 1000;

  return {
    wamid: `${remoteJid}:${id}`,
    waId: remoteJid,
    // Group subject is set from the group list; pushName would be the sender, not the group.
    contactName: group ? null : msg.pushName || null,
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
    waTimestamp: tsMs > 0 ? new Date(tsMs) : new Date(),
  };
}

/** Save a row only if its chat is selected for backup; otherwise just remember the chat. */
async function storeRow(row: UpsertMessageInput): Promise<boolean> {
  if (await isBackupEnabled(row.waId)) {
    await upsertMessage(row);
    return true;
  }
  await touchConversation({
    waId: row.waId,
    contactName: row.contactName,
    phoneNumberId: row.phoneNumberId,
    displayPhoneNumber: row.displayPhoneNumber,
    waTimestamp: row.waTimestamp,
  });
  return false;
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

const MEDIA_KINDS = [
  "imageMessage",
  "videoMessage",
  "audioMessage",
  "documentMessage",
  "stickerMessage",
] as const;

/**
 * If the message carries an image/video/audio/document/sticker, download it and point the row
 * at the saved file. Failures are logged and never block the text from being saved.
 */
async function attachMedia(msg: WAMessage, row: UpsertMessageInput): Promise<void> {
  const content = extractMessageContent(msg.message ?? undefined);
  if (!content) return;
  const kind = MEDIA_KINDS.find((k) => content[k]);
  if (!kind) return;

  // Already downloaded on an earlier pass (e.g. live, then backfill): keep the existing file.
  const existing = await getMessageMedia(row.wamid);
  if (existing?.media_id) return;

  const info = content[kind] as {
    mimetype?: string | null;
    fileName?: string | null;
    fileLength?: Parameters<typeof toNumber>[0];
  };
  const sizeMb = toNumber(info.fileLength) / (1024 * 1024);
  if (sizeMb > config.mediaMaxMb) {
    console.warn(`Skipping ${kind} ${row.wamid}: ${sizeMb.toFixed(1)} MB exceeds MEDIA_MAX_MB`);
    return;
  }

  try {
    const data = await downloadMessageMedia(msg);
    const mime = baseMime(info.mimetype || "application/octet-stream");
    const name =
      (kind === "documentMessage" && info.fileName) || `${msg.key.id}.${extFor(mime)}`;
    row.mediaId = await saveMediaFile(row.waId, row.wamid, name, data);
    row.mimeType = mime;
    row.payload = { ...(msg as object), fileName: name };
  } catch (e) {
    console.warn(`Media download failed for ${row.wamid}: ${e instanceof Error ? e.message : e}`);
  }
}

/** Live message from the socket: log it, store it, and answer direct-chat commands. */
async function persistLiveMessage(msg: WAMessage): Promise<void> {
  const row = buildRow(msg);
  if (!row) return;

  await logWebhook({ source: "baileys", message: msg });
  if (await isBackupEnabled(row.waId)) await attachMedia(msg, row);
  const saved = await storeRow(row);
  if (saved) {
    console.log(`Backed up ${row.messageType} from ${row.waId}`);
  }

  const group = isJidGroup(row.waId);
  if (!msg.key.fromMe && !group && row.body) {
    await handleCommands(row.waId, row.body);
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

/**
 * Resolve with the messages from the next on-demand history response.
 * Resolves with [] on timeout so the backfill loop can stop cleanly.
 */
function waitForOnDemandHistory(timeoutMs: number): Promise<WAMessage[]> {
  return new Promise((resolve) => {
    const current = sock;
    if (!current) {
      resolve([]);
      return;
    }
    const onSet = (data: {
      messages: WAMessage[];
      syncType?: proto.HistorySync.HistorySyncType | null;
    }) => {
      if (data.syncType !== proto.HistorySync.HistorySyncType.ON_DEMAND) return;
      console.log(`Backfill: on-demand history received (${data.messages?.length ?? 0} messages)`);
      clearTimeout(timer);
      current.ev.off("messaging-history.set", onSet);
      resolve(data.messages ?? []);
    };
    const timer = setTimeout(() => {
      current.ev.off("messaging-history.set", onSet);
      resolve([]);
    }, timeoutMs);
    current.ev.on("messaging-history.set", onSet);
  });
}

export function getBackfillStatus(jid: string): BackfillStatus | null {
  return backfills.get(jid) ?? null;
}

/**
 * Pull older messages for a selected group from the phone, going backwards from
 * the oldest message already stored, and save them. Runs in the background.
 */
export function startBackfill(jid: string): { ok: true } | { ok: false; error: string } {
  if (!sock || state.status !== "open") {
    return { ok: false, error: "WhatsApp is not connected" };
  }
  if (backfillRunning) {
    return { ok: false, error: "A backfill is already running" };
  }
  backfillRunning = true;
  const status: BackfillStatus = {
    state: "running",
    fetched: 0,
    saved: 0,
    batches: 0,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    error: null,
  };
  backfills.set(jid, status);
  void runBackfill(jid, status).finally(() => {
    backfillRunning = false;
  });
  return { ok: true };
}

/** History requests we sent to the phone, kept so Baileys can resend them on retry receipts. */
const sentPeerRequests = new Map<string, proto.IMessage>();

async function runBackfill(jid: string, status: BackfillStatus): Promise<void> {
  try {
    let anchor = await getBackfillAnchor(jid);
    if (!anchor) {
      throw new Error(
        "No stored message to start from yet. Wait for one live message in this group, then retry.",
      );
    }

    for (let i = 0; i < BACKFILL_MAX_BATCHES; i++) {
      if (!sock || state.status !== "open") {
        throw new Error("WhatsApp disconnected during backfill");
      }

      // Listen before sending so a fast response can't be missed.
      const pending = waitForOnDemandHistory(BACKFILL_FETCH_TIMEOUT_MS);
      const requestId = await sock.fetchMessageHistory(
        BACKFILL_BATCH_SIZE,
        { remoteJid: jid, fromMe: anchor.fromMe, id: anchor.id },
        anchor.tsMs,
      );
      // The phone often can't decrypt the very first peer message on a fresh session and
      // sends a retry receipt. Baileys can only re-send it if getMessage() returns it.
      if (requestId) {
        sentPeerRequests.set(requestId, {
          protocolMessage: {
            type: proto.Message.ProtocolMessage.Type.PEER_DATA_OPERATION_REQUEST_MESSAGE,
            peerDataOperationRequestMessage: {
              peerDataOperationRequestType:
                proto.Message.PeerDataOperationRequestType.HISTORY_SYNC_ON_DEMAND,
              historySyncOnDemandRequest: {
                chatJid: jid,
                oldestMsgFromMe: anchor.fromMe,
                oldestMsgId: anchor.id,
                oldestMsgTimestampMs: anchor.tsMs,
                onDemandMsgCount: BACKFILL_BATCH_SIZE,
              },
            },
          },
        });
      }
      const batch = (await pending).filter(
        (m) => m.key.remoteJid === jid,
      );
      status.batches += 1;
      console.log(`Backfill ${jid}: batch ${status.batches} returned ${batch.length} messages`);
      if (!batch.length) break;

      status.fetched += batch.length;
      for (const msg of batch) {
        const row = buildRow(msg);
        if (!row) continue;
        await attachMedia(msg, row);
        if (await storeRow(row)) status.saved += 1;
      }

      // Walk further back from the oldest message in this batch.
      const oldest = batch
        .map((m) => ({ m, ts: toNumber(m.messageTimestamp) * 1000 }))
        .filter((x) => x.ts > 0 && x.m.key.id)
        .sort((a, b) => a.ts - b.ts)[0];
      if (!oldest || oldest.ts >= anchor.tsMs) break;
      anchor = {
        id: oldest.m.key.id!,
        fromMe: Boolean(oldest.m.key.fromMe),
        tsMs: oldest.ts,
      };
    }

    status.state = "done";
  } catch (e) {
    status.state = "error";
    status.error = e instanceof Error ? e.message : String(e);
  } finally {
    status.finishedAt = new Date().toISOString();
  }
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
    const logger = pino({ level: process.env.BAILEYS_LOG_LEVEL ?? "silent" });
    const { state: authState, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    // Fixed vs article: fetchLatestBaileysVersion often causes Connection Failure
    // before QR; use current WhatsApp Web version instead.
    const { version, isLatest } = await fetchLatestWaWebVersion({});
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
      // Baileys defaults this to `() => !!syncFullHistory`, which drops every history
      // message (including our on-demand backfill responses). Allow only on-demand.
      shouldSyncHistoryMessage: (history) =>
        history.syncType === proto.HistorySync.HistorySyncType.ON_DEMAND,
      markOnlineOnConnect: false,
      generateHighQualityLinkPreview: false,
      getMessage: async (key) => (key.id ? sentPeerRequests.get(key.id) : undefined),
    });

    sock = next;

    next.ev.on("creds.update", saveCreds);

    next.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        state.status = "qr";
        state.qrDataUrl = await QRCode.toDataURL(qr, { margin: 1, width: 320 });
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
        state.user = { id, name: next.user?.name };
        console.log("Connected to WhatsApp!", id);
      }
    });

    // Handle every message in the batch, not only messages[0].
    next.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify" && type !== "append") return;
      for (const msg of messages) {
        try {
          if (!msg.message) continue;
          await persistLiveMessage(msg);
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
