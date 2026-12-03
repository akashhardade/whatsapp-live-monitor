import AdmZip from "adm-zip";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { parseChatExport, type DateOrder } from "./chatExport.js";
import { config } from "./config.js";
import { importMessages, listLiveFingerprints, type ImportRow } from "./db.js";

const MAX_ATTACHMENT_BYTES = 200 * 1024 * 1024;

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  heic: "image/heic",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  "3gp": "video/3gpp",
  opus: "audio/ogg",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  amr: "audio/amr",
  wav: "audio/wav",
  pdf: "application/pdf",
  vcf: "text/vcard",
};

export type ImportOptions = {
  groupKey: string;
  filePath: string;
  originalName: string;
  includeMedia: boolean;
  dateOrder: DateOrder;
  selfName?: string;
};

export type ImportSummary = {
  parsed: number;
  inserted: number;
  existing: number;
  skippedLive: number;
  attachmentsSaved: number;
  attachmentsMissing: number;
  attachmentsSkipped: number;
  dateOrder: "dmy" | "mdy";
};

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");

function safeName(name: string): string {
  const base = path.basename(name).replace(/[^\w.\- ()+]/g, "_").slice(0, 120);
  return base || "file";
}

function mimeFor(name: string): string | null {
  const ext = path.extname(name).slice(1).toLowerCase();
  return MIME_BY_EXT[ext] ?? null;
}

function typeFor(name: string, mime: string | null): string {
  if (/^STK-/i.test(name) || /sticker/i.test(name)) return "sticker";
  if (mime?.startsWith("image/")) return "image";
  if (mime?.startsWith("video/")) return "video";
  if (mime?.startsWith("audio/")) return "audio";
  return "document";
}

export async function importChatFile(opts: ImportOptions): Promise<ImportSummary> {
  const buf = await fs.readFile(opts.filePath);
  const isZip =
    /\.zip$/i.test(opts.originalName) || (buf[0] === 0x50 && buf[1] === 0x4b); // "PK"

  let chatText: string;
  const media = new Map<string, AdmZip.IZipEntry>();

  if (isZip) {
    const zip = new AdmZip(buf);
    const entries = zip.getEntries().filter((e) => !e.isDirectory);
    const txts = entries.filter(
      (e) => /\.txt$/i.test(e.entryName) && !e.entryName.startsWith("__MACOSX/"),
    );
    if (!txts.length) throw new Error("No chat .txt file found inside the zip");
    const chat =
      txts.find((e) => /(^|\/)_chat\.txt$/i.test(e.entryName)) ??
      txts.find((e) => /whatsapp chat/i.test(e.entryName)) ??
      txts.sort((a, b) => b.header.size - a.header.size)[0];
    chatText = chat.getData().toString("utf8");
    if (opts.includeMedia) {
      for (const e of entries) {
        if (e === chat || e.entryName.startsWith("__MACOSX/")) continue;
        media.set(path.basename(e.entryName).toLowerCase(), e);
      }
    }
  } else {
    chatText = buf.toString("utf8");
  }

  const { messages, dateOrder } = parseChatExport(chatText, opts.dateOrder);
  if (!messages.length) {
    throw new Error(
      "No messages recognised. Make sure this is a WhatsApp 'Export chat' file (try changing the date format).",
    );
  }

  const live = await listLiveFingerprints(opts.groupKey);
  const groupDir = sha1(opts.groupKey).slice(0, 16);
  const mediaRoot = path.resolve(config.mediaDir);
  const self = opts.selfName?.trim().toLowerCase();

  const seen = new Map<string, number>();
  const rows: ImportRow[] = [];
  const summary: ImportSummary = {
    parsed: messages.length,
    inserted: 0,
    existing: 0,
    skippedLive: 0,
    attachmentsSaved: 0,
    attachmentsMissing: 0,
    attachmentsSkipped: 0,
    dateOrder,
  };

  for (const m of messages) {
    // Same message in the same second (e.g. identical "ok") gets a stable #n suffix.
    const fp = `${m.at.getTime()}|${m.sender ?? ""}|${m.text}|${m.attachment ?? ""}`;
    const n = (seen.get(fp) ?? 0) + 1;
    seen.set(fp, n);
    const wamid = `import:${opts.groupKey}:${sha1(`${fp}#${n}`).slice(0, 24)}`;

    // Skip messages we already captured live (same minute + same text).
    if (
      m.sender &&
      m.text &&
      live.has(`${Math.floor(m.at.getTime() / 60000)}|${m.text}`)
    ) {
      summary.skippedLive += 1;
      continue;
    }

    if (!m.sender) {
      rows.push({
        wamid,
        direction: "inbound",
        sender: null,
        messageType: "system",
        body: m.text,
        mediaId: null,
        mimeType: null,
        payload: { source: "import", importedFrom: opts.originalName },
        at: m.at,
      });
      continue;
    }

    let messageType = "text";
    let mediaId: string | null = null;
    let mimeType: string | null = null;
    const payload: Record<string, unknown> = {
      source: "import",
      importedFrom: opts.originalName,
      pushName: m.sender,
    };

    if (m.attachment) {
      mimeType = mimeFor(m.attachment);
      messageType = typeFor(m.attachment, mimeType);
      payload.fileName = m.attachment;

      const entry = media.get(m.attachment.toLowerCase());
      if (entry && entry.header.size <= MAX_ATTACHMENT_BYTES) {
        const rel = path.join(groupDir, `${sha1(wamid).slice(0, 12)}-${safeName(m.attachment)}`);
        const abs = path.resolve(mediaRoot, rel);
        if (abs.startsWith(mediaRoot + path.sep)) {
          await fs.mkdir(path.dirname(abs), { recursive: true });
          await fs.writeFile(abs, entry.getData());
          mediaId = `file:${rel}`;
          summary.attachmentsSaved += 1;
        }
      } else if (entry) {
        summary.attachmentsSkipped += 1;
      } else {
        summary.attachmentsMissing += 1;
      }
    } else if (m.mediaOmitted) {
      messageType = "media";
      summary.attachmentsMissing += 1;
    }

    rows.push({
      wamid,
      direction: self && m.sender.toLowerCase() === self ? "outbound" : "inbound",
      sender: m.sender,
      messageType,
      body: m.text,
      mediaId,
      mimeType,
      payload,
      at: m.at,
    });
  }

  const result = await importMessages(opts.groupKey, rows);
  summary.inserted = result.inserted;
  summary.existing = result.existing;
  return summary;
}
