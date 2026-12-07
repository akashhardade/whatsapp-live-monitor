# WhatsApp Cloud API Groups (official)

Separate clone of the live-monitor idea, built on **Meta WhatsApp Business Cloud API Groups** — not Baileys.

```
Meta Cloud API ──webhook──► this server ──► Postgres
                                 │
                                 └──► http://127.0.0.1:8788  (dashboard)
```

Parent Baileys project stays at the repo root. This app lives in `cloud-api/` so it does not write outside the workspace.

## Requirements

- Node 20+
- Docker (local Postgres on **5433**)
- Meta Developer app with WhatsApp product
- **Official Business Account (OBA)** phone number on Cloud API (not WhatsApp Business app / MSC)
- Public HTTPS URL for webhooks (ngrok / Cloudflare Tunnel)

## Limits (Meta)

- Max **8** participants per group
- Groups you **create** via API only (cannot read existing personal groups)
- No history endpoint — only messages your webhook receives after setup
- **Per-message pricing**

## Quick start

```bash
cd cloud-api
cp .env.example .env
# fill WHATSAPP_TOKEN, PHONE_NUMBER_ID, APP_SECRET, VERIFY_TOKEN, WABA_ID
npm install
npm run db:up
npm run db:migrate
npm run dev
```

Open [http://127.0.0.1:8788](http://127.0.0.1:8788) → login (`admin` / `admin` by default) → **Setup** → **Groups** → **Dashboard**.

### Webhook

```bash
ngrok http 8788
# Callback URL: https://YOUR_SUBDOMAIN.ngrok-free.app/webhook
```

In Meta Developer → WhatsApp → Configuration subscribe to:

- `messages`
- `group_lifecycle_update`
- `group_participants_update`
- `group_settings_update`
- `group_status_update`

### Invite template

In WhatsApp Manager Template Library, add a **Group invite link** utility template. Put its name in `GROUP_INVITE_TEMPLATE` in `.env`.

## Flow

1. **Create group** → Meta returns async; `group_lifecycle_update` webhook stores `group_id` + `invite_link`
2. **Send invite template** to a phone (or share the invite link)
3. Member joins → participant webhook
4. Messages in the group → `messages` webhook with `group_id` → Postgres → live dashboard

## Ports (avoids clash with Baileys app)

| | Baileys root | This folder |
|---|---|---|
| App | 8787 | **8788** |
| Postgres | 5432 | **5433** |
| Container | `wa-live-db` | `wa-cloud-db` |
