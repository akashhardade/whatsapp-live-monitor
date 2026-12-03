import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");

const EXT_BY_SUBTYPE: Record<string, string> = {
  jpeg: "jpg",
  mpeg: "mp3",
  quicktime: "mov",
  "3gpp": "3gp",
  plain: "txt",
  "vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};

/** Base MIME type without parameters, e.g. "audio/ogg; codecs=opus" -> "audio/ogg". */
export function baseMime(mimetype: string): string {
  return mimetype.split(";")[0].trim().toLowerCase();
}

/** File extension for a MIME type, e.g. "image/jpeg" -> "jpg". */
export function extFor(mimetype: string): string {
  const sub = (baseMime(mimetype).split("/")[1] ?? "").replace(/[^a-z0-9.+-]/g, "");
  return EXT_BY_SUBTYPE[sub] ?? (sub.slice(0, 8) || "bin");
}

function safeName(name: string): string {
  const base = path.basename(name).replace(/[^\w.\- ()+]/g, "_").slice(0, 120);
  return base || "file";
}

/**
 * Write an attachment under MEDIA_DIR and return the `file:<relative path>` id stored in
 * messages.media_id. Layout matches the chat-import feature, so both sources share one store.
 */
export async function saveMediaFile(
  groupKey: string,
  wamid: string,
  name: string,
  data: Buffer,
): Promise<string> {
  const root = path.resolve(config.mediaDir);
  const rel = path.join(sha1(groupKey).slice(0, 16), `${sha1(wamid).slice(0, 12)}-${safeName(name)}`);
  const abs = path.resolve(root, rel);
  if (!abs.startsWith(root + path.sep)) throw new Error("Refusing to write outside MEDIA_DIR");
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, data);
  return `file:${rel}`;
}
