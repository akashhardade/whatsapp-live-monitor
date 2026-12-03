import "dotenv/config";

function required(name: string, fallback?: string): string {
  const v = process.env[name]?.trim() || fallback;
  if (!v) throw new Error(`Missing env ${name}. Copy .env.example → .env`);
  return v;
}

export const config = {
  port: Number(process.env.PORT || 8787),
  databaseUrl: required(
    "DATABASE_URL",
    "postgres://wa:wa@127.0.0.1:5432/wa_live",
  ),
  verifyToken: required("VERIFY_TOKEN", "dev-verify-token"),
  appSecret: process.env.APP_SECRET?.trim() || "",
  whatsappToken: process.env.WHATSAPP_TOKEN?.trim() || "",
  phoneNumberId: process.env.PHONE_NUMBER_ID?.trim() || "",
  skipSignature: (process.env.SKIP_SIGNATURE || "false").toLowerCase() === "true",
  authUser: required("AUTH_USER", "admin"),
  authPassword: required("AUTH_PASSWORD", "admin"),
  sessionSecret: required("SESSION_SECRET", "dev-session-secret-change-me"),
  /** Where imported chat attachments are stored on disk. */
  mediaDir: process.env.MEDIA_DIR?.trim() || "data/media",
  /** Max size of an uploaded chat export (.txt / .zip), in MB. */
  importMaxMb: Number(process.env.IMPORT_MAX_MB || 500),
  /** Live/backfilled attachments larger than this are skipped (text is still saved), in MB. */
  mediaMaxMb: Number(process.env.MEDIA_MAX_MB || 200),
};
