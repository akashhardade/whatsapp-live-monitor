import crypto from "node:crypto";
import { config } from "./config.js";

/** Validate Meta `X-Hub-Signature-256` when APP_SECRET is set. */
export function verifySignature(rawBody: Buffer, header: string | undefined): boolean {
  if (config.skipSignature) return true;
  if (!config.appSecret) {
    // Dev convenience: allow when secret not configured yet.
    return true;
  }
  if (!header?.startsWith("sha256=")) return false;
  const expected = header.slice("sha256=".length);
  const digest = crypto
    .createHmac("sha256", config.appSecret)
    .update(rawBody)
    .digest("hex");
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(digest, "hex"));
  } catch {
    return false;
  }
}
