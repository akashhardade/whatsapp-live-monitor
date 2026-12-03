# WhatsApp Live Monitor

From-scratch live backup for **WhatsApp Business Cloud API** → **Postgres**, with a laptop monitor UI.

This is **not** the Flutter Chat Archiver app. Consumer WhatsApp has no official live API. Official live messages only arrive if chats go through a **WhatsApp Business** number connected to Meta Cloud API.

```
WhatsApp users
    │
    ▼
Meta Cloud API  ──webhook──►  this server  ──►  Postgres
                                   │
                                   └──►  http://localhost:8787  (live table UI)
```

## Requirements

- Node 20+
- Docker (for local Postgres)
- A [Meta Developer](https://developers.facebook.com/) app with WhatsApp product
- A WhatsApp Business phone number (test number is fine to start)
- A public HTTPS URL for webhooks (ngrok / Cloudflare Tunnel / cloud host)

## Quick start

```bash
cd /Users/vervalimacbook/Downloads/whatsapp-live-monitor
cp .env.example .env
npm install
npm run db:up          # Postgres on :5432 (schema auto-loads)
npm run db:migrate     # safe to re-run
npm run dev
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787).

### Expose webhook

```bash
# example
ngrok http 8787
# Callback URL: https://YOUR_SUBDOMAIN.ngrok-free.app/webhook
```

In Meta Developer → WhatsApp → Configuration:

1. Callback URL = `https://…/webhook`
2. Verify token = same as `VERIFY_TOKEN` in `.env`
3. Subscribe to **messages**
4. Put **App Secret** in `APP_SECRET`, access token in `WHATSAPP_TOKEN`, phone number id in `PHONE_NUMBER_ID`

Send a message to the business number → row appears in the UI and in Postgres.

## Query from laptop

```bash
docker exec -it wa-live-db psql -U wa -d wa_live
```

```sql
select c.contact_name, m.message_type, m.body, m.wa_timestamp
from messages m
join conversations c on c.id = m.conversation_id
where m.direction = 'inbound'
order by m.wa_timestamp desc
limit 50;
```

Or point any SQL client at `postgres://wa:wa@127.0.0.1:5432/wa_live`.

## What this does / does not do

| Does | Does not |
|---|---|
| Real-time inbound Business messages into Postgres | Read normal personal WhatsApp groups |
| Live browser monitor + SQL | Replace Chat Archiver’s Drive text archives |
| Message status webhook rows | Unofficial WhatsApp Web / rooted phone scrapers |

If you need personal/group consumer chats, stay on export-based tools (like Chat Archiver). For **true live monitoring of a business line**, this folder is the working path.

## Files

| Path | Role |
|---|---|
| `src/index.ts` | HTTP server: webhook + monitor + API |
| `src/parseWebhook.ts` | Meta payload → message rows |
| `sql/schema.sql` | Postgres tables |
| `docker-compose.yml` | Local Postgres 16 |
