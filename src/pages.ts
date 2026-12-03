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
      --text: #e7ecf3;
      --muted: #8b9bb4;
      --accent: #25d366;
      --line: #2a3648;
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
    table { width: 100%; border-collapse: collapse; }
    th, td {
      text-align: left;
      padding: 8px 6px;
      border-bottom: 1px solid var(--line);
      vertical-align: top;
      font-size: 0.92rem;
    }
    th { color: var(--muted); font-weight: 600; }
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
      ${error ? `<p class="error">${error}</p>` : ""}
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
        <form method="post" action="/api/backup-targets/toggle">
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

export function backupsPage(
  rows: Array<{
    at: string;
    group_key: string;
    group_label: string;
    sender: string;
    direction: string;
    message_type: string;
    body: string | null;
  }>,
): string {
  if (!rows.length) {
    return shell(
      "Backed up data",
      `<div class="card">
        <h2 style="margin-top:0">Backed up data</h2>
        <p class="muted">No backed up messages yet. Connect WhatsApp, select a group, then wait for live messages.</p>
      </div>`,
      appNav,
    );
  }

  const groups = new Map<
    string,
    {
      label: string;
      key: string;
      messages: typeof rows;
    }
  >();

  for (const row of rows) {
    const key = row.group_key;
    const existing = groups.get(key);
    if (existing) {
      existing.messages.push(row);
    } else {
      groups.set(key, {
        key,
        label: row.group_label || row.group_key,
        messages: [row],
      });
    }
  }

  const sections = [...groups.values()]
    .map((group) => {
      const sorted = [...group.messages].sort(
        (a, b) => new Date(a.at).getTime() - new Date(b.at).getTime(),
      );
      const rowsHtml = sorted
        .map(
          (r) => `<tr>
            <td>${esc(r.sender)}</td>
            <td>${esc(r.body || "")}</td>
            <td>${esc(r.at)}</td>
            <td>${esc(r.direction)} / ${esc(r.message_type)}</td>
          </tr>`
        )
        .join("");

      return `<div class="card">
        <h2 style="margin-top:0">${esc(group.label)}</h2>
        <p class="muted">${esc(group.key)} · ${sorted.length} message${sorted.length === 1 ? "" : "s"}</p>
        <table>
          <thead>
            <tr>
              <th>Sender</th>
              <th>Data</th>
              <th>Time</th>
              <th>Type</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>`;
    })
    .join("");

  return shell(
    "Backed up data",
    `<div class="card">
      <h2 style="margin-top:0">Backed up data</h2>
      <p class="muted">Messages grouped by chat/group.</p>
    </div>
    ${sections}`,
    appNav,
  );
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
