import express from "express";
import {
  clearSession,
  getSessionUser,
  requireAuth,
  setSession,
  verifyCredentials,
} from "./auth.js";
import {
  cloudConfigured,
  config,
} from "./config.js";
import {
  createGroup,
  getInviteLink,
  listGroups,
  sendGroupInviteTemplate,
  sendGroupText,
} from "./cloudApi.js";
import {
  getFeedSignatures,
  listGroupMessages,
  listStoredGroups,
  logWebhook,
  markGroupDeleted,
  pool,
  upsertGroup,
  upsertMessage,
} from "./db.js";
import { parseWebhook } from "./parseWebhook.js";
import {
  dashboardPage,
  groupsPage,
  loginPage,
  renderChat,
  renderSidebar,
  setupPage,
} from "./pages.js";
import { verifySignature } from "./signature.js";

const app = express();

/** Webhook needs raw body for signature check. */
app.get("/webhook", (req, res) => {
  const mode = String(req.query["hub.mode"] || "");
  const token = String(req.query["hub.verify_token"] || "");
  const challenge = String(req.query["hub.challenge"] || "");
  if (mode === "subscribe" && token === config.verifyToken) {
    res.status(200).send(challenge);
    return;
  }
  res.sendStatus(403);
});

app.post(
  "/webhook",
  express.raw({ type: "*/*", limit: "5mb" }),
  async (req, res) => {
    try {
      const raw = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(String(req.body || ""), "utf8");
      if (!verifySignature(raw, req.header("x-hub-signature-256"))) {
        res.sendStatus(401);
        return;
      }
      const payload = JSON.parse(raw.toString("utf8") || "{}");
      const parsed = parseWebhook(payload);
      await logWebhook(parsed.fields[0] ?? null, payload);

      for (const ev of parsed.groupEvents) {
        if (ev.type === "group_delete" || ev.type === "group_deleted") {
          await markGroupDeleted(ev.groupId);
          continue;
        }
        await upsertGroup({
          groupId: ev.groupId,
          subject: ev.subject,
          description: ev.description,
          inviteLink: ev.inviteLink,
          joinApprovalMode: ev.joinApprovalMode,
          requestId: ev.requestId,
          status: ev.type === "group_create" ? "active" : undefined,
          participantCount: ev.participantCount,
          phoneNumberId: ev.phoneNumberId,
          payload: ev.payload,
        });
        // Drop temporary pending row created at create-time (before Meta returned group_id).
        if (ev.requestId) {
          await pool.query(
            `delete from wa_groups where group_id = $1 and status = 'pending'`,
            [`pending:${ev.requestId}`],
          );
        }
      }

      for (const msg of parsed.messages) {
        if (msg.waId.startsWith("g:")) {
          const groupId = msg.waId.slice(2);
          await upsertGroup({
            groupId,
            phoneNumberId: msg.phoneNumberId,
            subject: msg.contactName?.startsWith("Group ") ? null : msg.contactName,
          });
          if (msg.contactName?.startsWith("Group ")) {
            const stored = await listStoredGroups();
            const known = stored.find((g) => g.group_id === groupId);
            msg.contactName = known?.subject || msg.contactName;
          }
        }
        await upsertMessage(msg);
      }

      res.sendStatus(200);
    } catch (e) {
      console.error("webhook error", e);
      res.sendStatus(500);
    }
  },
);

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.get("/login", (req, res) => {
  if (getSessionUser(req)) {
    res.redirect("/setup");
    return;
  }
  res.type("html").send(loginPage());
});

app.post("/login", (req, res) => {
  const username = String(req.body.username || "");
  const password = String(req.body.password || "");
  if (!verifyCredentials(username, password)) {
    res.status(401).type("html").send(loginPage("Invalid username or password"));
    return;
  }
  setSession(res, username);
  res.redirect("/setup");
});

app.get("/logout", (_req, res) => {
  clearSession(res);
  res.redirect("/login");
});

app.get("/", requireAuth, (_req, res) => {
  res.redirect("/setup");
});

app.get("/setup", requireAuth, (req, res) => {
  res.type("html").send(
    setupPage({
      configured: cloudConfigured(),
      phoneNumberId: config.phoneNumberId,
      wabaId: config.wabaId,
      graphApiVersion: config.graphApiVersion,
      inviteTemplate: config.groupInviteTemplate,
      notice: typeof req.query.ok === "string" ? req.query.ok : undefined,
      error: typeof req.query.err === "string" ? req.query.err : undefined,
    }),
  );
});

app.get("/groups", requireAuth, async (req, res) => {
  const groups = await listStoredGroups();
  res.type("html").send(
    groupsPage({
      configured: cloudConfigured(),
      groups,
      notice: typeof req.query.ok === "string" ? req.query.ok : undefined,
      error: typeof req.query.err === "string" ? req.query.err : undefined,
    }),
  );
});

app.get("/dashboard", requireAuth, async (req, res) => {
  const groups = await listStoredGroups();
  const requested = typeof req.query.group === "string" ? req.query.group : "";
  const selectedId =
    groups.find((g) => g.group_id === requested)?.group_id ?? groups[0]?.group_id ?? null;
  const groupKey = selectedId ? `g:${selectedId}` : null;
  const messages = groupKey ? await listGroupMessages(groupKey) : [];
  const sigs = await getFeedSignatures(groupKey);
  res.type("html").send(
    dashboardPage({
      sig: sigs.sig,
      gsig: sigs.gsig,
      groups,
      selectedId,
      messages,
      notice: typeof req.query.ok === "string" ? req.query.ok : undefined,
      error: typeof req.query.err === "string" ? req.query.err : undefined,
    }),
  );
});

app.get("/api/dashboard/live", requireAuth, async (req, res) => {
  try {
    const group = typeof req.query.group === "string" ? req.query.group : "";
    const groupKey = group ? `g:${group}` : null;
    const sigs = await getFeedSignatures(groupKey);
    if (sigs.sig === req.query.sig && sigs.gsig === (req.query.gsig ?? "")) {
      res.json({ changed: false });
      return;
    }
    const groups = await listStoredGroups();
    const selected = groups.find((g) => g.group_id === group) ?? null;
    const body: Record<string, unknown> = {
      changed: true,
      sig: sigs.sig,
      gsig: sigs.gsig,
      sidebar: renderSidebar(groups, selected?.group_id ?? null),
    };
    if (selected && sigs.gsig !== (req.query.gsig ?? "")) {
      body.chat = renderChat(true, await listGroupMessages(`g:${selected.group_id}`));
    }
    res.setHeader("Cache-Control", "no-store");
    res.json(body);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

app.post("/api/groups/create", requireAuth, async (req, res) => {
  try {
    const subject = String(req.body.subject || "").trim();
    if (!subject) throw new Error("Subject is required");
    const description = String(req.body.description || "").trim();
    const joinApprovalMode =
      req.body.join_approval_mode === "approval_required"
        ? "approval_required"
        : "auto_approve";
    const result = await createGroup({
      subject,
      description: description || undefined,
      joinApprovalMode,
    });
    // Meta often returns request_id; group_id arrives on webhook.
    const requestId =
      typeof (result as { request_id?: string }).request_id === "string"
        ? (result as { request_id: string }).request_id
        : null;
    if (requestId) {
      await upsertGroup({
        groupId: `pending:${requestId}`,
        subject,
        description: description || null,
        joinApprovalMode,
        requestId,
        status: "pending",
        phoneNumberId: config.phoneNumberId,
        payload: result,
      });
    }
    res.redirect(
      "/groups?ok=" +
        encodeURIComponent(
          "Create requested. Wait for group_lifecycle_update webhook for group id + invite link.",
        ),
    );
  } catch (e) {
    res.redirect("/groups?err=" + encodeURIComponent(e instanceof Error ? e.message : String(e)));
  }
});

app.get("/api/groups/sync", requireAuth, async (_req, res) => {
  try {
    const remote = await listGroups(100);
    for (const g of remote) {
      if (!g.id) continue;
      await upsertGroup({
        groupId: g.id,
        subject: g.subject ?? null,
        description: g.description ?? null,
        joinApprovalMode: g.join_approval_mode ?? null,
        participantCount: g.total_participant_count ?? null,
        status: "active",
        phoneNumberId: config.phoneNumberId,
        payload: g,
      });
    }
    res.redirect(
      "/groups?ok=" + encodeURIComponent(`Synced ${remote.length} group(s) from Meta`),
    );
  } catch (e) {
    res.redirect("/groups?err=" + encodeURIComponent(e instanceof Error ? e.message : String(e)));
  }
});

app.post("/api/groups/invite-link", requireAuth, async (req, res) => {
  try {
    const groupId = String(req.body.group_id || "").trim();
    if (!groupId) throw new Error("group_id required");
    const link = await getInviteLink(groupId);
    await upsertGroup({ groupId, inviteLink: link, status: "active" });
    res.redirect(
      "/groups?ok=" + encodeURIComponent(link ? `Invite link refreshed` : "No invite link returned"),
    );
  } catch (e) {
    res.redirect("/groups?err=" + encodeURIComponent(e instanceof Error ? e.message : String(e)));
  }
});

app.post("/api/groups/invite", requireAuth, async (req, res) => {
  try {
    const groupId = String(req.body.group_id || "").trim();
    const to = String(req.body.to || "").trim();
    if (!groupId || !to) throw new Error("group_id and recipient phone required");
    await sendGroupInviteTemplate({ to, groupId });
    res.redirect(
      "/groups?ok=" +
        encodeURIComponent(`Invite template sent to ${to.replace(/\D/g, "")}`),
    );
  } catch (e) {
    res.redirect("/groups?err=" + encodeURIComponent(e instanceof Error ? e.message : String(e)));
  }
});

app.post("/api/groups/send", requireAuth, async (req, res) => {
  const groupId = String(req.body.group_id || "").trim();
  const redirectTo =
    typeof req.body.redirect === "string" && req.body.redirect.startsWith("/")
      ? req.body.redirect
      : "/groups";
  const back = (params: string) => {
    const join = redirectTo.includes("?") ? "&" : "?";
    return `${redirectTo}${join}${params}`;
  };
  try {
    const text = String(req.body.text || "").trim();
    if (!groupId || !text) throw new Error("group_id and text required");
    const result = await sendGroupText(groupId, text);
    const wamid = result.messages?.[0]?.id;
    if (wamid) {
      await upsertMessage({
        wamid,
        waId: `g:${groupId}`,
        contactName: null,
        phoneNumberId: config.phoneNumberId,
        direction: "outbound",
        waFrom: config.phoneNumberId,
        waTo: groupId,
        messageType: "text",
        body: text,
        payload: result,
        waTimestamp: new Date(),
      });
      await upsertGroup({ groupId, status: "active" });
    }
    res.redirect(back("ok=" + encodeURIComponent("Message sent")));
  } catch (e) {
    res.redirect(back("err=" + encodeURIComponent(e instanceof Error ? e.message : String(e))));
  }
});

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("select 1");
    res.json({
      ok: true,
      cloudConfigured: cloudConfigured(),
      phoneNumberId: config.phoneNumberId || null,
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e) });
  }
});

app.get("/api/messages", requireAuth, async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const { listRecent } = await import("./db.js");
  res.json(await listRecent(limit));
});

app.listen(config.port, () => {
  console.log(`WhatsApp Cloud Groups on http://127.0.0.1:${config.port}`);
  console.log(`Flow: /login → /setup → /groups → /dashboard`);
  console.log(`Webhook: http://127.0.0.1:${config.port}/webhook (expose with HTTPS tunnel)`);
  if (!cloudConfigured()) {
    console.warn("WHATSAPP_TOKEN / PHONE_NUMBER_ID not set — copy cloud-api/.env.example → .env");
  }
});
