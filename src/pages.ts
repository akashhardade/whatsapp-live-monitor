function shell(title: string, body: string, nav = ""): string {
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
    .empty { padding: 28px 16px; color: var(--muted); text-align: center; }
  </style>
</head>
<body>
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
};

export function backupsPage(opts: {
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

  const sidebar = opts.groups.length
    ? opts.groups
        .map(
          (g) => `<a class="group-item ${g.key === opts.selectedKey ? "active" : ""}"
              href="/backups?group=${encodeURIComponent(g.key)}">
            <div class="group-name">${esc(g.label)}</div>
            <div class="group-meta">${g.message_count} msgs · ${g.last_at ? esc(formatDay(g.last_at)) : "no messages yet"}</div>
          </a>`,
        )
        .join("")
    : `<div class="empty">No groups selected for backup.<br/><a href="/select">Select groups</a></div>`;

  let chat: string;
  if (!selected) {
    chat = `<div class="empty">Select a group on the left to view its backup.</div>`;
  } else if (!opts.messages.length) {
    chat = `<div class="empty">No messages saved for this group yet.<br/>Run a backfill or wait for live messages.</div>`;
  } else {
    let lastDay = "";
    const parts: string[] = [];
    for (const m of opts.messages) {
      const day = formatDay(m.at);
      if (day !== lastDay) {
        parts.push(`<div class="day"><span>${esc(day)}</span></div>`);
        lastDay = day;
      }
      const out = m.direction === "outbound";
      const typeTag =
        m.message_type && m.message_type !== "text"
          ? ` <span class="pill">${esc(m.message_type)}</span>`
          : "";
      parts.push(`<div class="bubble ${out ? "out" : ""}">
          ${out ? "" : `<div class="who">${esc(shortSender(m.sender))}</div>`}
          <div class="text">${esc(m.body || "")}${typeTag}</div>
          <div class="meta-line">${esc(formatTime(m.at))}</div>
        </div>`);
    }
    chat = parts.join("");
  }

  const statusText = opts.backfill
    ? `Backfill: <strong>${esc(opts.backfill.state)}</strong> · batches ${opts.backfill.batches} · fetched ${opts.backfill.fetched} · saved ${opts.backfill.saved}${
        opts.backfill.error ? ` · <span class="error">${esc(opts.backfill.error)}</span>` : ""
      }`
    : "Backfill not run yet for this group.";

  const header = selected
    ? `<div class="pane-head">
         <div>
           <div style="font-weight:600;font-size:1rem">${esc(selected.label)}</div>
           <div class="muted" style="font-size:0.8rem">${esc(selected.kind)} · ${selected.message_count} messages · ${esc(selected.key)}</div>
         </div>
         <form class="inline-form" method="post" action="/api/backfill">
           <input type="hidden" name="jid" value="${esc(selected.key)}" />
           <button class="btn" type="submit" ${opts.waConnected ? "" : "disabled"}>Backfill older history</button>
         </form>
       </div>
       <div class="status-bar">${statusText}</div>`
    : `<div class="pane-head"><h2>Conversation</h2></div>`;

  const banner = opts.waConnected
    ? `<span class="pill live">WhatsApp live</span>`
    : `<span class="pill off">WhatsApp disconnected</span>`;

  return shell(
    "Backed up data",
    `<div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
       <div>
         <strong>Backup dashboard</strong>
         <div class="muted" style="font-size:0.85rem">${opts.groups.length} group${opts.groups.length === 1 ? "" : "s"} backed up</div>
       </div>
       <div>${banner}</div>
     </div>
     ${opts.notice ? `<p class="ok">${esc(opts.notice)}</p>` : ""}
     ${opts.error ? `<p class="error">${esc(opts.error)}</p>` : ""}
     <div class="dash">
       <aside class="pane">
         <div class="pane-head"><h2>Groups</h2></div>
         <div class="group-list">${sidebar}</div>
       </aside>
       <section class="pane">
         ${header}
         <div class="chat-body">${chat}</div>
       </section>
     </div>`,
    appNav,
  );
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
