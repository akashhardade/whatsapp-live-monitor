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
  getFeedSignatures,
  getMessageMedia,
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
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import multer from "multer";
import { importChatFile } from "./importChat.js";
import { monitorHtml } from "./monitor.html.js";
import {
  backupsPage,
  connectPage,
  loginPage,
  renderChat,
  renderSidebar,
  selectPage,
} from "./pages.js";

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
  const sigs = await getFeedSignatures(selectedKey);

  res.type("html").send(
    backupsPage({
      sig: sigs.sig,
      gsig: sigs.gsig,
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

/** Polled by the dashboard: returns fresh sidebar/chat HTML only when something changed. */
app.get("/api/backups/live", requireAuth, async (req, res) => {
  try {
    const group = typeof req.query.group === "string" ? req.query.group : "";
    const sigs = await getFeedSignatures(group || null);
    if (sigs.sig === req.query.sig && sigs.gsig === (req.query.gsig ?? "")) {
      res.json({ changed: false });
      return;
    }
    const groups = await listBackupGroups();
    const selected = groups.find((g) => g.key === group) ?? null;
    const body: Record<string, unknown> = {
      changed: true,
      sig: sigs.sig,
      gsig: sigs.gsig,
      sidebar: renderSidebar(groups, selected?.key ?? null),
    };
    if (selected && sigs.gsig !== (req.query.gsig ?? "")) {
      body.chat = renderChat(true, await listGroupMessages(selected.key));
      body.meta = `${selected.kind} · ${selected.message_count} messages`;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json(body);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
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

const upload = multer({
  dest: path.join(os.tmpdir(), "wa-live-import"),
  limits: { fileSize: config.importMaxMb * 1024 * 1024, files: 1 },
});

/** Import a WhatsApp "Export chat" file (.txt, or .zip with media) into a backed-up group. */
app.post(
  "/api/import",
  requireAuth,
  (req, res, next) => {
    upload.single("file")(req, res, (err: unknown) => {
      if (!err) return next();
      const msg =
        (err as { code?: string }).code === "LIMIT_FILE_SIZE"
          ? `File too large (max ${config.importMaxMb} MB)`
          : String(err);
      res.redirect("/backups?err=" + encodeURIComponent(msg));
    });
  },
  async (req, res) => {
    const jid = String(req.body?.jid || "").trim();
    const back = (params: string) =>
      `/backups?group=${encodeURIComponent(jid)}&${params}`;
    const file = req.file;
    try {
      if (!jid) throw new Error("Group is required");
      if (!file) throw new Error("Choose a .txt or .zip chat export");
      if (!(await isBackupEnabled(jid))) {
        throw new Error("Select this group for backup first");
      }
      const order = String(req.body.date_order || "auto");
      const s = await importChatFile({
        groupKey: jid,
        filePath: file.path,
        originalName: file.originalname,
        includeMedia: req.body.include_media === "on",
        dateOrder: order === "dmy" || order === "mdy" ? order : "auto",
        selfName: String(req.body.self_name || ""),
      });
      const parts = [
        `Imported ${s.inserted} new message${s.inserted === 1 ? "" : "s"} (${s.parsed} in file)`,
      ];
      if (s.existing) parts.push(`${s.existing} already imported`);
      if (s.skippedLive) parts.push(`${s.skippedLive} already captured live`);
      if (s.attachmentsSaved) parts.push(`${s.attachmentsSaved} attachments saved`);
      if (s.attachmentsMissing) parts.push(`${s.attachmentsMissing} without file`);
      if (s.attachmentsSkipped) parts.push(`${s.attachmentsSkipped} too large`);
      res.redirect(back("ok=" + encodeURIComponent(`${parts.join(" · ")} · dates read as ${s.dateOrder === "dmy" ? "DD/MM" : "MM/DD"}`)));
    } catch (e) {
      res.redirect(back("err=" + encodeURIComponent(e instanceof Error ? e.message : String(e))));
    } finally {
      if (file) await fs.unlink(file.path).catch(() => {});
    }
  },
);

const INLINE_MIME = /^(image\/(jpeg|png|gif|webp)|video\/(mp4|webm|quicktime)|audio\/.+)$/;

/** Serve an imported attachment. Only whitelisted types render inline; everything else downloads. */
app.get("/api/media", requireAuth, async (req, res) => {
  const wamid = String(req.query.m || "");
  const media = await getMessageMedia(wamid);
  if (!media?.media_id?.startsWith("file:")) {
    res.status(404).send("Not found");
    return;
  }
  const root = path.resolve(config.mediaDir);
  const abs = path.resolve(root, media.media_id.slice("file:".length));
  if (!abs.startsWith(root + path.sep)) {
    res.status(400).send("Bad path");
    return;
  }
  const mime = media.mime_type || "application/octet-stream";
  const inline = INLINE_MIME.test(mime);
  const name = media.file_name || path.basename(abs);
  res.setHeader("Content-Type", inline ? mime : "application/octet-stream");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'");
  res.setHeader(
    "Content-Disposition",
    `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`,
  );
  res.sendFile(abs, (err) => {
    if (err && !res.headersSent) res.status(404).send("File missing");
  });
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
