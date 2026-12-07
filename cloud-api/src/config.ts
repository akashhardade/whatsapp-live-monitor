import "dotenv/config";

function required(name: string, fallback?: string): string {
  const v = process.env[name]?.trim() || fallback;
  if (!v) throw new Error(`Missing env ${name}. Copy .env.example → .env`);
  return v;
}

export const config = {
  port: Number(process.env.PORT || 8788),
  databaseUrl: required(
    "DATABASE_URL",
    "postgres://wa:wa@127.0.0.1:5433/wa_cloud",
  ),
  graphApiVersion: process.env.GRAPH_API_VERSION?.trim() || "v22.0",
  verifyToken: required("VERIFY_TOKEN", "dev-verify-token"),
  appSecret: process.env.APP_SECRET?.trim() || "",
  whatsappToken: process.env.WHATSAPP_TOKEN?.trim() || "",
  phoneNumberId: process.env.PHONE_NUMBER_ID?.trim() || "",
  wabaId: process.env.WABA_ID?.trim() || "",
  groupInviteTemplate: process.env.GROUP_INVITE_TEMPLATE?.trim() || "group_invite_link_en",
  groupInviteTemplateLang: process.env.GROUP_INVITE_TEMPLATE_LANG?.trim() || "en",
  skipSignature: (process.env.SKIP_SIGNATURE || "false").toLowerCase() === "true",
  authUser: required("AUTH_USER", "admin"),
  authPassword: required("AUTH_PASSWORD", "admin"),
  sessionSecret: required("SESSION_SECRET", "dev-session-secret-change-me"),
};

export function cloudConfigured(): boolean {
  return Boolean(config.whatsappToken && config.phoneNumberId);
}
