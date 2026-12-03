function shell(title: string, body: string, nav = "", wide = false): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    :root {
      --bg: #0f1419;
      --panel: #1a2332;
      --panel-2: #0d141d;
      --text: #e7ecf3;
      --muted: #8b9bb4;
      --accent: #25d366;
      --line: #2a3648;
      --bubble-in: #1f2c3d;
      --bubble-out: #144d37;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "IBM Plex Sans", "Segoe UI", sans-serif;
      background: radial-gradient(1200px 600px at 10% -10%, #1b3a2a 0%, var(--bg) 55%);
      color: var(--text);
      min-height: 100vh;
    }
    header, main { max-width: 960px; margin: 0 auto; padding: 24px; }
    h1 { margin: 0 0 8px; font-size: 1.5rem; }
    h1 span { color: var(--accent); }
    p, .muted { color: var(--muted); }
    nav { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 12px; }
    nav a, .btn {
      color: var(--text);
      text-decoration: none;
      border: 1px solid var(--line);
      background: #243246;
      border-radius: 8px;
      padding: 8px 12px;
      font: inherit;
      cursor: pointer;
    }
    nav a:hover, .btn:hover { border-color: var(--accent); }
    .btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .card {
      background: color-mix(in srgb, var(--panel) 92%, black);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 16px;
      margin-top: 16px;
    }
    label { display: block; margin: 12px 0 6px; color: var(--muted); font-size: 0.85rem; }
    input, select, textarea {
      width: 100%;
      border: 1px solid var(--line);
      background: #121a26;
      color: var(--text);
      border-radius: 8px;
      padding: 10px 12px;
      font: inherit;
    }
    .row {
      display: flex;
      gap: 12px;
      align-items: center;
      padding: 12px 0;
      border-bottom: 1px solid var(--line);
    }
    .row:last-child { border-bottom: 0; }
    .grow { flex: 1; min-width: 0; }
    .error { color: #ff8f8f; }
    .ok { color: var(--accent); }
    .qr {
      display: block;
      width: 280px;
      max-width: 100%;
      background: white;
      border-radius: 12px;
      padding: 12px;
      margin: 12px 0;
    }
    .pill {
      display: inline-block;
      font-size: 0.7rem;
      padding: 2px 8px;
      border-radius: 999px;
      background: #243246;
      color: var(--muted);
      vertical-align: middle;
    }
    .pill.live { background: #163d2b; color: var(--accent); }
    .pill.off { background: #3d2222; color: #ff8f8f; }
    .inline-form { margin: 0; }
    table { width: 100%; border-collapse: collapse; }
    th, td {
      text-align: left;
      padding: 8px 6px;
      border-bottom: 1px solid var(--line);
      vertical-align: top;
      font-size: 0.92rem;
    }
    th { color: var(--muted); font-weight: 600; }

    /* Backup dashboard */
    .dash {
      display: grid;
      grid-template-columns: 260px 1fr;
      gap: 16px;
      margin-top: 16px;
    }
    @media (max-width: 800px) { .dash { grid-template-columns: 1fr; } }
    .pane {
      background: var(--panel-2);
      border: 1px solid var(--line);
      border-radius: 14px;
      overflow: hidden;
      min-width: 0;
    }
    .pane-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 14px 16px;
      border-bottom: 1px solid var(--line);
      background: var(--panel);
    }
    .pane-head h2 {
      margin: 0;
      font-size: 0.85rem;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted);
    }
    .group-list { max-height: 72vh; overflow: auto; }
    .group-item {
      display: block;
      padding: 12px 16px;
      border-bottom: 1px solid var(--line);
      color: var(--text);
      text-decoration: none;
    }
    .group-item:hover { background: #1c2838; }
    .group-item.active { background: #1e3348; box-shadow: inset 3px 0 0 var(--accent); }
    .group-name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .group-meta { color: var(--muted); font-size: 0.78rem; margin-top: 3px; }
    .chat-body {
      padding: 16px 20px 24px;
      max-height: 68vh;
      overflow: auto;
    }
    .day { text-align: center; margin: 18px 0 10px; }
    .day span {
      background: #243246;
      color: var(--muted);
      padding: 4px 12px;
      border-radius: 999px;
      font-size: 0.75rem;
    }
    .bubble {
      max-width: 72%;
      background: var(--bubble-in);
      border-radius: 10px;
      padding: 7px 11px 5px;
      margin: 5px 0;
      word-break: break-word;
    }
    .bubble.out { margin-left: auto; background: var(--bubble-out); }
    .who { color: var(--accent); font-size: 0.78rem; font-weight: 600; margin-bottom: 2px; }
    .text { white-space: pre-wrap; font-size: 0.95rem; line-height: 1.4; }
    .meta-line { color: var(--muted); font-size: 0.7rem; text-align: right; margin-top: 3px; }
    .status-bar {
      padding: 10px 16px;
      border-bottom: 1px solid var(--line);
      font-size: 0.85rem;
      color: var(--muted);
    }
    .status-bar strong { color: var(--text); }
    .media img, .media video { max-width: 100%; max-height: 320px; border-radius: 8px; display: block; margin-bottom: 4px; }
    .media audio { width: 260px; max-width: 100%; margin-bottom: 4px; }
    .file-link { color: var(--accent); font-size: 0.85rem; text-decoration: none; word-break: break-all; }
    .file-note { color: var(--muted); font-size: 0.8rem; margin-bottom: 3px; }
    .sys { text-align: center; margin: 8px 0; }
    .sys span { color: var(--muted); font-size: 0.75rem; background: #1a2433; padding: 3px 10px; border-radius: 999px; }
    .import-panel { padding: 14px 16px; border-bottom: 1px solid var(--line); background: #0f1824; }
    .import-form {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px 16px;
      align-items: end;
    }
    .import-form label { display: grid; gap: 4px; margin: 0; color: var(--muted); font-size: 0.8rem; }
    .import-form label.check { display: flex; gap: 8px; align-items: center; padding-bottom: 10px; }
    .import-form label.check input { width: auto; }
    .import-form .hint { grid-column: 1 / -1; font-size: 0.8rem; margin: 0; }

    /* Wide, full-height dashboard layout */
    body.wide { height: 100vh; display: flex; flex-direction: column; }
    body.wide header {
      max-width: none;
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      padding: 14px 24px;
    }
    body.wide header h1 { margin: 0; }
    body.wide header nav { margin: 0; }
    body.wide main {
      max-width: none;
      width: 100%;
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      padding: 0 24px 20px;
    }
    body.wide .dash {
      flex: 1;
      min-height: 0;
      margin-top: 12px;
      grid-template-columns: minmax(260px, 340px) minmax(0, 1fr);
      grid-template-rows: minmax(0, 1fr);
    }
    .dash .pane { display: flex; flex-direction: column; min-height: 0; }
    .dash .group-list, .dash .chat-body { flex: 1; min-height: 0; max-height: none; overflow: auto; }
    .dash-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
    .dash-top .title { font-weight: 600; }
    .flash { margin: 8px 0 0; padding: 8px 12px; border-radius: 8px; font-size: 0.9rem; background: #16241d; }
    .flash.error { background: #2d1c1c; }
    .search { padding: 8px 10px; font-size: 0.85rem; }
    .side-search { padding: 10px 12px; border-bottom: 1px solid var(--line); }
    .group-item { display: flex; gap: 12px; align-items: center; }
    .group-item > div:last-child { min-width: 0; flex: 1; }
    .avatar {
      flex: none;
      width: 38px;
      height: 38px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      font-weight: 700;
      font-size: 0.95rem;
      color: #fff;
    }
    .avatar.lg { width: 42px; height: 42px; }
    .dash .pane-head { flex-wrap: wrap; }
    body.wide nav a { padding: 6px 10px; font-size: 0.9rem; }
    .head-title { display: flex; gap: 12px; align-items: center; min-width: 0; flex: 1 1 260px; }
    .head-title > div:last-child { min-width: 0; }
    .head-title .name { font-weight: 600; font-size: 1rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tools { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .tools .search { width: 220px; }
    .btn.sm { padding: 6px 10px; font-size: 0.85rem; }
    .chat-body { background: #0b1118; padding: 12px clamp(14px, 4vw, 56px) 24px; }
    .day { position: sticky; top: 4px; z-index: 1; }
    .day span { box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4); }
    .bubble { max-width: min(72%, 760px); width: fit-content; min-width: 96px; }
    @media (max-width: 800px) {
      body.wide { height: auto; display: block; }
      body.wide main { display: block; padding: 0 12px 16px; }
      body.wide header { padding: 12px; }
      body.wide .dash { grid-template-columns: 1fr; grid-template-rows: auto; height: auto; }
      .dash .group-list { max-height: 30vh; }
      .dash .chat-body { max-height: 70vh; }
      .tools .search { width: 100%; }
    }
    .empty { padding: 28px 16px; color: var(--muted); text-align: center; }
  </style>
</head>
<body${wide ? ' class="wide"' : ""}>
  <header>
    <h1>WhatsApp <span>Live</span> Backup</h1>
    ${nav}
  </header>
  <main>${body}</main>
</body>
</html>`;
}

const appNav = `
  <nav>
    <a href="/connect">WhatsApp login</a>
    <a href="/select">Select groups</a>
    <a href="/backups">Backed up data</a>
    <a href="/monitor">Live monitor</a>
    <a href="/logout">Logout</a>
  </nav>`;

export function loginPage(error?: string): string {
  return shell(
    "Login",
    `<div class="card" style="max-width:420px">
      <h2 style="margin-top:0">App login</h2>
      <p class="muted">Sign in, scan WhatsApp QR, then select groups for live backup.</p>
      ${error ? `<p class="error">${esc(error)}</p>` : ""}
      <form method="post" action="/login">
        <label for="username">Username</label>
        <input id="username" name="username" autocomplete="username" required />
        <label for="password">Password</label>
        <input id="password" name="password" type="password" autocomplete="current-password" required />
        <p style="margin-top:16px"><button class="btn" type="submit">Login</button></p>
      </form>
    </div>`,
  );
}

export function connectPage(opts: {
  status: string;
  qrDataUrl: string | null;
  user: { id: string; name?: string } | null;
  lastError: string | null;
}): string {
  const connected = opts.status === "open";
  const body = connected
    ? `<div class="card">
        <h2 style="margin-top:0">WhatsApp connected</h2>
        <p class="ok">Linked as ${esc(opts.user?.name || opts.user?.id || "user")}</p>
        <p class="muted">${esc(opts.user?.id || "")}</p>
        <p><a class="btn" href="/select">Select groups to backup</a></p>
      </div>`
    : `<div class="card">
        <h2 style="margin-top:0">Scan QR to link WhatsApp</h2>
        <p class="muted">Status: <strong>${esc(opts.status)}</strong>. Open WhatsApp → Linked devices → Link a device.</p>
        ${
          opts.qrDataUrl
            ? `<img class="qr" src="${opts.qrDataUrl}" alt="WhatsApp QR code" />`
            : `<p class="muted">Waiting for QR… this page refreshes every 3s.</p>`
        }
        ${opts.lastError ? `<p class="error">${esc(opts.lastError)}</p>` : ""}
      </div>
      <script>setTimeout(() => location.reload(), 3000)</script>`;

  return shell("WhatsApp login", body, appNav);
}

export function selectPage(opts: {
  waConnected: boolean;
  groups: Array<{
    target_key: string;
    label: string;
    kind: string;
    message_count: number;
    selected: boolean;
  }>;
  targets: Array<{
    target_key: string;
    label: string | null;
    kind: string;
    enabled: boolean;
  }>;
  notice?: string;
  error?: string;
}): string {
  const groupRows = opts.groups.length
    ? opts.groups
        .map(
          (g) => `<div class="row">
        <div class="grow">
          <strong>${esc(g.label)}</strong>
          <div class="muted">${esc(g.kind)} · ${esc(g.target_key)} · ${g.message_count} msgs</div>
        </div>
        <form class="inline-form" method="post" action="/api/backup-targets/toggle">
          <input type="hidden" name="target_key" value="${esc(g.target_key)}" />
          <input type="hidden" name="label" value="${esc(g.label)}" />
          <input type="hidden" name="kind" value="${esc(g.kind)}" />
          <input type="hidden" name="enabled" value="${g.selected ? "false" : "true"}" />
          <button class="btn" type="submit">${g.selected ? "Selected ✓" : "Select for backup"}</button>
        </form>
      </div>`,
        )
        .join("")
    : `<p class="muted">${
        opts.waConnected
          ? "No groups found on this account yet."
          : 'WhatsApp not connected. Go to <a href="/connect">WhatsApp login</a> first.'
      }</p>`;

  const selected = opts.targets.filter((t) => t.enabled);
  const selectedList = selected.length
    ? `<ul>${selected
        .map(
          (t) =>
            `<li><strong>${esc(t.label || t.target_key)}</strong> <span class="muted">(${esc(t.kind)} · ${esc(t.target_key)})</span></li>`,
        )
        .join("")}</ul>`
    : `<p class="muted">None selected yet. Only selected groups are archived live.</p>`;

  return shell(
    "Select groups",
    `${opts.notice ? `<p class="ok">${esc(opts.notice)}</p>` : ""}
     ${opts.error ? `<p class="error">${esc(opts.error)}</p>` : ""}
     <div class="card">
       <h2 style="margin-top:0">1. Select group for live backup</h2>
       <!-- <p class="muted">Groups come from Baileys <code>groupFetchAllParticipating()</code> after QR login.</p> -->
       ${groupRows}
     </div>
     <div class="card">
       <h2 style="margin-top:0">2. Send to a group (optional)</h2>
       <form method="post" action="/api/send" style="display:grid;gap:8px">
         <div>
           <label for="jid">Group / chat JID</label>
           <input id="jid" name="jid" placeholder="1234567890-123456@g.us" required />
         </div>
         <div>
           <label for="text">Message</label>
           <textarea id="text" name="text" rows="3" required>Hello everyone! This is an automated message.</textarea>
         </div>
         <div><button class="btn" type="submit">Send</button></div>
       </form>
     </div>
     <div class="card">
       <h2 style="margin-top:0">3. Currently backing up</h2>
       ${selectedList}
       <p><a class="btn" href="/backups">View backed up data</a></p>
     </div>`,
    appNav,
  );
}

type DashboardGroup = {
  key: string;
  label: string;
  kind: string;
  message_count: number;
  last_at: Date | string | null;
};

type DashboardMessage = {
  wamid: string;
  at: Date | string;
  direction: string;
  message_type: string;
  body: string | null;
  sender: string;
  push_name?: string | null;
  media_id?: string | null;
  mime_type?: string | null;
  file_name?: string | null;
};

function mediaHtml(m: DashboardMessage): string {
  const name = m.file_name || "attachment";
  if (m.media_id?.startsWith("file:")) {
    const url = `/api/media?m=${encodeURIComponent(m.wamid)}`;
    const mime = m.mime_type || "";
    if (/^image\/(jpeg|png|gif|webp)$/.test(mime)) {
      return `<div class="media"><a href="${url}" target="_blank"><img src="${url}" loading="lazy" alt="${esc(name)}" /></a></div>`;
    }
    if (/^video\/(mp4|webm|quicktime)$/.test(mime)) {
      return `<div class="media"><video controls preload="none" src="${url}"></video></div>`;
    }
    if (mime.startsWith("audio/")) {
      return `<div class="media"><audio controls preload="none" src="${url}"></audio></div>`;
    }
    return `<div class="media"><a class="file-link" href="${url}" download>📎 ${esc(name)}</a></div>`;
  }
  if (m.file_name) return `<div class="file-note">📎 ${esc(m.file_name)} <span class="muted">(not included in import)</span></div>`;
  if (m.message_type === "media") return `<div class="file-note">📎 media <span class="muted">(not included in export)</span></div>`;
  return "";
}

export function renderSidebar(groups: DashboardGroup[], selectedKey: string | null): string {
  if (!groups.length) {
    return `<div class="empty">No groups selected for backup.<br/><a href="/select">Select groups</a></div>`;
  }
  return groups
    .map(
      (g) => `<a class="group-item ${g.key === selectedKey ? "active" : ""}"
          href="/backups?group=${encodeURIComponent(g.key)}">
        ${avatar(g.label)}
        <div>
          <div class="group-name">${esc(g.label)}</div>
          <div class="group-meta">${g.message_count} msgs · ${g.last_at ? esc(formatDay(g.last_at)) : "no messages yet"}</div>
        </div>
      </a>`,
    )
    .join("");
}

export function renderChat(hasGroup: boolean, messages: DashboardMessage[]): string {
  if (!hasGroup) {
    return `<div class="empty">Select a group on the left to view its backup.</div>`;
  }
  if (!messages.length) {
    return `<div class="empty">No messages saved for this group yet.<br/>Import an exported chat above, or wait for live messages.</div>`;
  }
  let lastDay = "";
  const parts: string[] = [];
  for (const m of messages) {
    // Internal WhatsApp bookkeeping messages carry no content worth showing.
    if (/^(protocolMessage|senderKeyDistributionMessage|messageContextInfo)$/.test(m.message_type)) continue;
    const day = formatDay(m.at);
    if (day !== lastDay) {
      parts.push(`<div class="day"><span>${esc(day)}</span></div>`);
      lastDay = day;
    }
    if (m.message_type === "system") {
      parts.push(`<div class="sys"><span>${esc(m.body || "")}</span></div>`);
      continue;
    }
    const out = m.direction === "outbound";
    const media = mediaHtml(m);
    const typeTag =
      !media && m.message_type && m.message_type !== "text"
        ? ` <span class="pill">${esc(m.message_type)}</span>`
        : "";
    parts.push(`<div class="bubble ${out ? "out" : ""}">
        ${out ? "" : `<div class="who">${esc(m.push_name || shortSender(m.sender))}</div>`}
        ${media}
        <div class="text">${esc(m.body || "")}${typeTag}</div>
        <div class="meta-line">${esc(formatTime(m.at))}</div>
      </div>`);
  }
  return parts.join("");
}

export function backupsPage(opts: {
  /** Change-detection tokens for the live-update poller (all messages / selected group). */
  sig?: string;
  gsig?: string;
  waConnected: boolean;
  groups: DashboardGroup[];
  selectedKey: string | null;
  messages: DashboardMessage[];
  backfill: {
    state: string;
    fetched: number;
    saved: number;
    batches: number;
    error: string | null;
  } | null;
  notice?: string;
  error?: string;
}): string {
  const selected = opts.groups.find((g) => g.key === opts.selectedKey) ?? null;

  const sidebar = renderSidebar(opts.groups, opts.selectedKey);
  const chat = renderChat(Boolean(selected), opts.messages);

  const statusText = opts.backfill
    ? `Backfill: <strong>${esc(opts.backfill.state)}</strong> · batches ${opts.backfill.batches} · fetched ${opts.backfill.fetched} · saved ${opts.backfill.saved}${
        opts.backfill.error ? ` · <span class="error">${esc(opts.backfill.error)}</span>` : ""
      }`
    : "";

  const importOpen = Boolean(selected) && !opts.messages.length;

  const header = selected
    ? `<div class="pane-head">
         <div class="head-title">
           ${avatar(selected.label, "lg")}
           <div>
             <div class="name">${esc(selected.label)}</div>
             <div class="muted" style="font-size:0.8rem" id="head-meta" title="${esc(selected.key)}">${esc(selected.kind)} · ${selected.message_count} messages</div>
           </div>
         </div>
         <div class="tools">
           <input class="search" id="msg-search" type="search" placeholder="Search messages…" />
           <button class="btn sm" type="button" id="import-toggle">⬆ Import chat</button>
           <form class="inline-form" method="post" action="/api/backfill">
             <input type="hidden" name="jid" value="${esc(selected.key)}" />
             <button class="btn sm" type="submit" ${opts.waConnected ? "" : "disabled"}>Backfill older history</button>
           </form>
         </div>
       </div>
       ${statusText ? `<div class="status-bar">${statusText}</div>` : ""}
       <div class="import-panel" id="import-panel" ${importOpen ? "" : "hidden"}>
         <form class="import-form" method="post" action="/api/import" enctype="multipart/form-data">
           <input type="hidden" name="jid" value="${esc(selected.key)}" />
           <label>Exported chat (.txt, or .zip with media)
             <input type="file" name="file" accept=".txt,.zip,text/plain,application/zip" required />
           </label>
           <label>Your name in this chat (optional)
             <input name="self_name" placeholder="Name exactly as in the export" />
           </label>
           <label>Date format in the file
             <select name="date_order">
               <option value="auto">Auto-detect</option>
               <option value="dmy">Day first (31/12/2024)</option>
               <option value="mdy">Month first (12/31/2024)</option>
             </select>
           </label>
           <label class="check"><input type="checkbox" name="include_media" checked /> Include attachments</label>
           <div><button class="btn" type="submit">Import</button></div>
           <p class="hint muted">In WhatsApp: open the group → group name → Export chat → Without media / Include media. Your name makes your messages show on the right. Re-importing the same file is safe; duplicates are skipped.</p>
         </form>
       </div>`
    : `<div class="pane-head"><h2>Conversation</h2></div>`;

  const banner = opts.waConnected
    ? `<span class="pill live">WhatsApp live</span>`
    : `<span class="pill off">WhatsApp disconnected</span>`;

  const live = JSON.stringify({
    group: opts.selectedKey ?? "",
    sig: opts.sig ?? "",
    gsig: opts.gsig ?? "",
  }).replace(/</g, "\\u003c");

  const script = `<script>
    (function () {
      var LIVE = ${live};
      var cb = document.querySelector('.chat-body');
      var list = document.querySelector('.group-list');
      var gs = document.getElementById('group-search');
      var ms = document.getElementById('msg-search');
      var meta = document.getElementById('head-meta');
      var stamp = document.getElementById('live-stamp');
      function down() { if (cb) cb.scrollTop = cb.scrollHeight; }
      function nearBottom() { return !cb || cb.scrollHeight - cb.scrollTop - cb.clientHeight < 120; }
      function filterGroups() {
        var q = gs ? gs.value.toLowerCase() : '';
        document.querySelectorAll('.group-item').forEach(function (a) {
          a.style.display = a.textContent.toLowerCase().indexOf(q) >= 0 ? '' : 'none';
        });
      }
      function filterMsgs() {
        var q = ms ? ms.value.toLowerCase() : '';
        document.querySelectorAll('.chat-body .bubble').forEach(function (b) {
          b.style.display = !q || b.textContent.toLowerCase().indexOf(q) >= 0 ? '' : 'none';
        });
      }
      down();
      window.addEventListener('load', down);
      if (gs) gs.addEventListener('input', filterGroups);
      if (ms) ms.addEventListener('input', filterMsgs);
      var it = document.getElementById('import-toggle'), ip = document.getElementById('import-panel');
      if (it && ip) it.addEventListener('click', function () { ip.hidden = !ip.hidden; });

      // Live updates: poll for new messages and swap them in without a page reload.
      function poll() {
        if (document.hidden) return next();
        var url = '/api/backups/live?sig=' + encodeURIComponent(LIVE.sig) +
          '&gsig=' + encodeURIComponent(LIVE.gsig) +
          (LIVE.group ? '&group=' + encodeURIComponent(LIVE.group) : '');
        fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
          .then(function (r) {
            var ct = r.headers.get('content-type') || '';
            return r.ok && ct.indexOf('json') >= 0 ? r.json() : null;
          })
          .then(function (d) {
            if (!d) return;
            if (stamp) stamp.textContent = 'live · updated ' + new Date().toLocaleTimeString();
            if (!d.changed) return;
            LIVE.sig = d.sig;
            if (list && d.sidebar != null) { list.innerHTML = d.sidebar; filterGroups(); }
            if (d.chat != null && cb) {
              var stick = nearBottom();
              cb.innerHTML = d.chat;
              LIVE.gsig = d.gsig;
              if (meta && d.meta) meta.textContent = d.meta;
              filterMsgs();
              if (stick) down();
            }
          })
          .catch(function () {})
          .then(next);
      }
      function next() { setTimeout(poll, 3000); }
      next();
    })();
  </script>`;

  return shell(
    "Backed up data",
    `<div class="dash-top">
       <div>
         <span class="title">Backup dashboard</span>
         <span class="muted" style="margin-left:8px;font-size:0.85rem">${opts.groups.length} group${opts.groups.length === 1 ? "" : "s"} backed up</span>
       </div>
       <div><span class="muted" id="live-stamp" style="font-size:0.8rem;margin-right:8px"></span>${banner}</div>
     </div>
     ${opts.notice ? `<div class="flash ok">${esc(opts.notice)}</div>` : ""}
     ${opts.error ? `<div class="flash error">${esc(opts.error)}</div>` : ""}
     <div class="dash">
       <aside class="pane">
         <div class="pane-head"><h2>Groups</h2><a class="muted" style="font-size:0.8rem" href="/select">Manage</a></div>
         <div class="side-search"><input class="search" id="group-search" type="search" placeholder="Search groups…" /></div>
         <div class="group-list">${sidebar}</div>
       </aside>
       <section class="pane">
         ${header}
         <div class="chat-body">${chat}</div>
       </section>
     </div>
     ${opts.backfill?.state === "running" ? `<script>setTimeout(() => location.reload(), 3000)</script>` : ""}
     ${script}`,
    appNav,
    true,
  );
}

function avatar(label: string, size = ""): string {
  let hash = 0;
  for (const ch of label) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  const initial = Array.from(label.trim())[0]?.toUpperCase() || "?";
  return `<div class="avatar ${size}" style="background:hsl(${hash % 360} 45% 34%)">${esc(initial)}</div>`;
}

function formatDay(value: Date | string): string {
  return new Date(value).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatTime(value: Date | string): string {
  return new Date(value).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function shortSender(sender: string): string {
  const digits = sender.split("@")[0] || sender;
  return digits.length > 6 ? `+${digits}` : digits || "Unknown";
}

function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[c]!,
  );
}
