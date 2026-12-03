import express from "express";
import {
  clearSession,
  getSessionUser,
  requireAuth,
  setSession,
  verifyCredentials,
} from "./auth.js";
import {
  getBackfillStatus,
  getWaStatus,
  listJoinedGroups,
  sendText,
  startBackfill,
  startBaileys,
} from "./baileys.js";
import { config } from "./config.js";
import {
  getUserData,
  isBackupEnabled,
  listBackedUpData,
  listBackupGroups,
  listBackupTargets,
  listConversations,
  listGroupMessages,
  listRecent,
  listSelectableGroups,
  pool,
  setBackupTargetEnabled,
  upsertBackupTarget,
} from "./db.js";
import { monitorHtml } from "./monitor.html.js";
import { backupsPage, connectPage, loginPage, selectPage } from "./pages.js";

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.get("/login", (req, res) => {
  if (getSessionUser(req)) {
    res.redirect("/connect");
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
  res.redirect("/connect");
});

app.get("/logout", (_req, res) => {
  clearSession(res);
  res.redirect("/login");
});

app.get("/", requireAuth, (_req, res) => {
  res.redirect("/connect");
});

app.get("/connect", requireAuth, (_req, res) => {
  const wa = getWaStatus();
  res.type("html").send(
    connectPage({
      status: wa.status,
      qrDataUrl: wa.qrDataUrl,
      user: wa.user,
      lastError: wa.lastError,
    }),
  );
});

app.get("/select", requireAuth, async (req, res) => {
  const wa = getWaStatus();
  const [joined, known, targets] = await Promise.all([
    listJoinedGroups().catch(() => []),
    listSelectableGroups(),
    listBackupTargets(),
  ]);

  const selectedKeys = new Set(
    targets.filter((t) => t.enabled).map((t) => t.target_key),
  );
  const knownByKey = new Map(known.map((k) => [k.target_key, k]));

  const groups = joined.map((g) => {
    const existing = knownByKey.get(g.id);
    return {
      target_key: g.id,
      label: g.subject,
      kind: "group",
      message_count: Number(existing?.message_count || 0),
      selected: selectedKeys.has(g.id),
    };
  });

  // Also show any previously seen chats/groups not returned by fetch (e.g. DMs).
  for (const k of known) {
    if (groups.some((g) => g.target_key === k.target_key)) continue;
    groups.push({
      target_key: k.target_key,
      label: k.label,
      kind: k.kind,
      message_count: Number(k.message_count || 0),
      selected: Boolean(k.selected),
    });
  }

  res.type("html").send(
    selectPage({
      waConnected: wa.status === "open",
      groups,
      targets,
      notice: typeof req.query.ok === "string" ? req.query.ok : undefined,
      error: typeof req.query.err === "string" ? req.query.err : undefined,
    }),
  );
});

app.get("/backups", requireAuth, async (req, res) => {
  const groups = await listBackupGroups();
  const requested = typeof req.query.group === "string" ? req.query.group : "";
  const selectedKey =
    groups.find((g) => g.key === requested)?.key ?? groups[0]?.key ?? null;
  const messages = selectedKey ? await listGroupMessages(selectedKey) : [];
  const wa = getWaStatus();

  res.type("html").send(
    backupsPage({
      waConnected: wa.status === "open",
      groups,
      selectedKey,
      messages,
      backfill: selectedKey ? getBackfillStatus(selectedKey) : null,
      notice: typeof req.query.ok === "string" ? req.query.ok : undefined,
      error: typeof req.query.err === "string" ? req.query.err : undefined,
    }),
  );
});

app.post("/api/backfill", requireAuth, async (req, res) => {
  const jid = String(req.body.jid || "").trim();
  const back = (params: string) =>
    `/backups?group=${encodeURIComponent(jid)}&${params}`;

  if (!jid) {
    res.redirect("/backups?err=" + encodeURIComponent("Group is required"));
    return;
  }
  if (!(await isBackupEnabled(jid))) {
    res.redirect(back("err=" + encodeURIComponent("Select this group for backup first")));
    return;
  }
  const result = startBackfill(jid);
  if (!result.ok) {
    res.redirect(back("err=" + encodeURIComponent(result.error)));
    return;
  }
  res.redirect(back("ok=" + encodeURIComponent("Backfill started. Refresh to see progress.")));
});

app.get("/api/backfill/status", requireAuth, (req, res) => {
  const jid = String(req.query.jid || "");
  res.json(getBackfillStatus(jid) ?? { state: "idle" });
});

app.get("/monitor", requireAuth, (_req, res) => {
  res.type("html").send(monitorHtml);
});

app.post("/api/backup-targets", requireAuth, async (req, res) => {
  try {
    const targetKey = String(req.body.target_key || "").trim();
    if (!targetKey) {
      res.redirect("/select?err=" + encodeURIComponent("Group/chat ID required"));
      return;
    }
    const kind = req.body.kind === "group" ? "group" : "chat";
    await upsertBackupTarget({
      targetKey,
      label: String(req.body.label || "").trim() || targetKey,
      kind,
      enabled: true,
    });
    res.redirect("/select?ok=" + encodeURIComponent(`Live backup enabled for ${targetKey}`));
  } catch (e) {
    res.redirect("/select?err=" + encodeURIComponent(String(e)));
  }
});

app.post("/api/backup-targets/toggle", requireAuth, async (req, res) => {
  try {
    const targetKey = String(req.body.target_key || "").trim();
    const enabled = String(req.body.enabled || "") === "true";
    if (!targetKey) {
      res.redirect("/select?err=" + encodeURIComponent("Missing target"));
      return;
    }
    const kind = req.body.kind === "group" ? "group" : "chat";
    const existing = await setBackupTargetEnabled(targetKey, enabled);
    if (!existing) {
      await upsertBackupTarget({
        targetKey,
        label: String(req.body.label || "").trim() || targetKey,
        kind,
        enabled,
      });
    }
    res.redirect(
      "/select?ok=" +
        encodeURIComponent(
          enabled ? `Selected ${targetKey}` : `Stopped backup for ${targetKey}`,
        ),
    );
  } catch (e) {
    res.redirect("/select?err=" + encodeURIComponent(String(e)));
  }
});

app.post("/api/send", requireAuth, async (req, res) => {
  try {
    const jid = String(req.body.jid || "").trim();
    const text = String(req.body.text || "").trim();
    if (!jid || !text) {
      res.redirect("/select?err=" + encodeURIComponent("jid and text required"));
      return;
    }
    await sendText(jid, text);
    res.redirect("/select?ok=" + encodeURIComponent(`Sent to ${jid}`));
  } catch (e) {
    res.redirect("/select?err=" + encodeURIComponent(String(e)));
  }
});

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("select 1");
    res.json({ ok: true, wa: getWaStatus().status });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e) });
  }
});

app.get("/api/wa/status", requireAuth, (_req, res) => {
  res.json(getWaStatus());
});

app.get("/api/wa/groups", requireAuth, async (_req, res) => {
  try {
    res.json(await listJoinedGroups());
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

app.get("/api/messages", requireAuth, async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  res.json(await listRecent(limit));
});

app.get("/api/conversations", requireAuth, async (_req, res) => {
  res.json(await listConversations());
});

app.get("/api/backups", requireAuth, async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 500, 2000);
  res.json(await listBackedUpData(limit));
});

app.get("/api/users/:waId", requireAuth, async (req, res) => {
  const waId = String(req.params.waId || "").trim();
  if (!waId) {
    res.status(400).json({ error: "waId required" });
    return;
  }
  const user = await getUserData(waId);
  if (!user) {
    res.status(404).json({ error: "User not found", wa_id: waId });
    return;
  }
  res.json(user);
});

app.listen(config.port, async () => {
  console.log(`WhatsApp Live Backup on http://127.0.0.1:${config.port}`);
  console.log(`Flow: /login → /connect (QR) → /select groups → /backups`);
  await startBaileys();
});
