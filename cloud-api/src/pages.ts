function esc(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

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
      align-items: flex-start;
      padding: 12px 0;
      border-bottom: 1px solid var(--line);
    }
    .row:last-child { border-bottom: 0; }
    .grow { flex: 1; min-width: 0; }
    .error { color: #ff8f8f; }
    .ok { color: var(--accent); }
    .pill {
      display: inline-block;
      font-size: 0.7rem;
      padding: 2px 8px;
      border-radius: 999px;
      background: #243246;
      color: var(--muted);
    }
    .pill.live { background: #163d2b; color: var(--accent); }
    .pill.off { background: #3d2222; color: #ff8f8f; }
    .inline-form { margin: 0; display: flex; gap: 8px; flex-wrap: wrap; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    @media (max-width: 700px) { .grid-2 { grid-template-columns: 1fr; } }

    body.wide { height: 100vh; display: flex; flex-direction: column; }
    body.wide header {
      max-width: none; width: 100%; display: flex; align-items: center;
      justify-content: space-between; gap: 16px; flex-wrap: wrap; padding: 14px 24px;
    }
    body.wide header h1 { margin: 0; }
    body.wide header nav { margin: 0; }
    body.wide main {
      max-width: none; width: 100%; flex: 1; min-height: 0;
      display: flex; flex-direction: column; padding: 0 24px 20px;
    }
    .dash {
      display: grid;
      grid-template-columns: minmax(260px, 340px) minmax(0, 1fr);
      gap: 16px; margin-top: 12px; flex: 1; min-height: 0;
    }
    @media (max-width: 800px) { .dash { grid-template-columns: 1fr; } }
    .pane {
      background: var(--panel-2); border: 1px solid var(--line);
      border-radius: 14px; overflow: hidden; min-width: 0;
      display: flex; flex-direction: column; min-height: 0;
    }
    .pane-head {
      display: flex; justify-content: space-between; align-items: center;
      gap: 12px; padding: 14px 16px; border-bottom: 1px solid var(--line); background: var(--panel);
    }
    .pane-head h2 {
      margin: 0; font-size: 0.85rem; text-transform: uppercase;
      letter-spacing: 0.08em; color: var(--muted);
    }
    .group-list, .chat-body { flex: 1; min-height: 0; overflow: auto; }
    .group-item {
      display: block; padding: 12px 16px; border-bottom: 1px solid var(--line);
      color: var(--text); text-decoration: none;
    }
    .group-item:hover { background: #1c2838; }
    .group-item.active { background: #1e3348; box-shadow: inset 3px 0 0 var(--accent); }
    .group-name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .group-meta { color: var(--muted); font-size: 0.78rem; margin-top: 3px; }
    .chat-body { padding: 16px 20px 24px; background: #0b1118; }
    .day { text-align: center; margin: 18px 0 10px; }
    .day span {
      background: #243246; color: var(--muted); padding: 4px 12px;
      border-radius: 999px; font-size: 0.75rem;
    }
    .bubble {
      max-width: 72%; background: var(--bubble-in); border-radius: 10px;
      padding: 7px 11px 5px; margin: 5px 0; word-break: break-word; width: fit-content;
    }
    .bubble.out { margin-left: auto; background: var(--bubble-out); }
    .who { color: var(--accent); font-size: 0.78rem; font-weight: 600; margin-bottom: 2px; }
    .text { white-space: pre-wrap; font-size: 0.95rem; line-height: 1.4; }
    .meta-line { color: var(--muted); font-size: 0.7rem; text-align: right; margin-top: 3px; }
    .empty { padding: 28px 16px; color: var(--muted); text-align: center; }
    .composer {
      display: flex; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--line); background: var(--panel);
    }
    .composer input { flex: 1; }
    .flash { margin: 8px 0 0; padding: 8px 12px; border-radius: 8px; font-size: 0.9rem; background: #16241d; }
    .flash.error { background: #2d1c1c; }
    code { font-size: 0.85em; }
  </style>
</head>
<body${wide ? ' class="wide"' : ""}>
  <header>
    <h1>WhatsApp <span>Cloud</span> Groups</h1>
    ${nav}
  </header>
  <main>${body}</main>
</body>
</html>`;
}

const appNav = `
  <nav>
    <a href="/setup">Setup</a>
    <a href="/groups">Groups</a>
    <a href="/dashboard">Dashboard</a>
    <a href="/logout">Logout</a>
  </nav>`;

function formatDay(at: Date | string): string {
  const d = new Date(at);
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatTime(at: Date | string): string {
  return new Date(at).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function shortSender(sender: string): string {
  if (!sender) return "unknown";
  if (sender.length <= 12) return sender;
  return sender.slice(-8);
}

export function loginPage(error?: string): string {
  return shell(
    "Login",
    `<div class="card" style="max-width:420px">
      <h2 style="margin-top:0">App login</h2>
      <p class="muted">Official Meta Cloud API Groups dashboard (paid / OBA).</p>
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

export function setupPage(opts: {
  configured: boolean;
  phoneNumberId: string;
  wabaId: string;
  graphApiVersion: string;
  inviteTemplate: string;
  notice?: string;
  error?: string;
}): string {
  return shell(
    "Setup",
    `${opts.notice ? `<p class="flash ok">${esc(opts.notice)}</p>` : ""}
     ${opts.error ? `<p class="flash error">${esc(opts.error)}</p>` : ""}
     <div class="card">
       <h2 style="margin-top:0">Cloud API status</h2>
       <p>
         Credentials:
         <span class="pill ${opts.configured ? "live" : "off"}">
           ${opts.configured ? "configured" : "missing token / phone number id"}
         </span>
       </p>
       <p class="muted">Phone number id: <code>${esc(opts.phoneNumberId || "(empty)")}</code></p>
       <p class="muted">WABA id: <code>${esc(opts.wabaId || "(empty)")}</code></p>
       <p class="muted">Graph version: <code>${esc(opts.graphApiVersion)}</code></p>
       <p class="muted">Invite template: <code>${esc(opts.inviteTemplate)}</code></p>
     </div>
     <div class="card">
       <h2 style="margin-top:0">Meta webhook</h2>
       <p class="muted">Expose this app with ngrok / Cloudflare Tunnel, then in Meta Developer → WhatsApp → Configuration:</p>
       <ol class="muted">
         <li>Callback URL = <code>https://YOUR_HOST/webhook</code></li>
         <li>Verify token = same as <code>VERIFY_TOKEN</code> in <code>.env</code></li>
         <li>Subscribe to <code>messages</code>, <code>group_lifecycle_update</code>, <code>group_participants_update</code>, <code>group_settings_update</code>, <code>group_status_update</code></li>
       </ol>
       <p class="muted">Groups API requires an Official Business Account (OBA). Max 8 participants. Per-message pricing applies.</p>
     </div>`,
    appNav,
  );
}

type GroupRow = {
  group_id: string;
  subject: string | null;
  description: string | null;
  invite_link: string | null;
  status: string;
  join_approval_mode: string | null;
  message_count?: number;
  last_at?: Date | string | null;
  participant_count?: number | null;
};

export function groupsPage(opts: {
  configured: boolean;
  groups: GroupRow[];
  notice?: string;
  error?: string;
}): string {
  const rows = opts.groups.length
    ? opts.groups
        .map(
          (g) => `<div class="row">
        <div class="grow">
          <strong>${esc(g.subject || "Untitled group")}</strong>
          <div class="muted">${esc(g.group_id)}</div>
          <div class="muted">
            ${esc(g.status)} · ${Number(g.message_count || 0)} msgs
            ${g.invite_link ? ` · <a href="${esc(g.invite_link)}" target="_blank" rel="noopener">invite link</a>` : " · invite pending webhook"}
          </div>
        </div>
        <div style="display:grid;gap:8px;min-width:240px">
          <form class="inline-form" method="post" action="/api/groups/invite-link">
            <input type="hidden" name="group_id" value="${esc(g.group_id)}" />
            <button class="btn" type="submit">Refresh invite</button>
          </form>
          <form method="post" action="/api/groups/invite">
            <input type="hidden" name="group_id" value="${esc(g.group_id)}" />
            <input name="to" placeholder="Invite phone e.g. 9198..." required />
            <button class="btn" type="submit" style="margin-top:6px">Send invite template</button>
          </form>
          <form method="post" action="/api/groups/send">
            <input type="hidden" name="group_id" value="${esc(g.group_id)}" />
            <textarea name="text" rows="2" placeholder="Message the group" required></textarea>
            <button class="btn" type="submit" style="margin-top:6px">Send message</button>
          </form>
        </div>
      </div>`,
        )
        .join("")
    : `<p class="muted">No groups stored yet. Create one below. After create, Meta sends group_id + invite_link on the lifecycle webhook.</p>`;

  return shell(
    "Groups",
    `${opts.notice ? `<p class="flash ok">${esc(opts.notice)}</p>` : ""}
     ${opts.error ? `<p class="flash error">${esc(opts.error)}</p>` : ""}
     ${
       !opts.configured
         ? `<p class="flash error">Set WHATSAPP_TOKEN and PHONE_NUMBER_ID in cloud-api/.env first.</p>`
         : ""
     }
     <div class="card">
       <h2 style="margin-top:0">Create Cloud API group</h2>
       <p class="muted">Creates via official Groups API. Members join by invite link (max 8).</p>
       <form method="post" action="/api/groups/create">
         <div class="grid-2">
           <div>
             <label for="subject">Subject</label>
             <input id="subject" name="subject" required maxlength="100" placeholder="Order updates" />
           </div>
           <div>
             <label for="join_approval_mode">Join mode</label>
             <select id="join_approval_mode" name="join_approval_mode">
               <option value="auto_approve">auto_approve</option>
               <option value="approval_required">approval_required</option>
             </select>
           </div>
         </div>
         <label for="description">Description</label>
         <textarea id="description" name="description" rows="2" placeholder="Optional"></textarea>
         <p style="margin-top:16px"><button class="btn" type="submit" ${opts.configured ? "" : "disabled"}>Create group</button></p>
       </form>
     </div>
     <div class="card">
       <h2 style="margin-top:0">Your groups</h2>
       <p><a class="btn" href="/api/groups/sync">Sync from Meta</a> <a class="btn" href="/dashboard">Open dashboard</a></p>
       ${rows}
     </div>`,
    appNav,
  );
}

type DashMessage = {
  wamid: string;
  at: Date | string;
  direction: string;
  message_type: string;
  body: string | null;
  sender: string;
  push_name?: string | null;
};

export function renderSidebar(groups: GroupRow[], selectedId: string | null): string {
  if (!groups.length) {
    return `<div class="empty">No groups yet.<br/><a href="/groups">Create a group</a></div>`;
  }
  return groups
    .map(
      (g) => `<a class="group-item ${g.group_id === selectedId ? "active" : ""}"
          href="/dashboard?group=${encodeURIComponent(g.group_id)}">
        <div class="group-name">${esc(g.subject || g.group_id)}</div>
        <div class="group-meta">${Number(g.message_count || 0)} msgs · ${
          g.last_at ? esc(formatDay(g.last_at)) : "no messages"
        }</div>
      </a>`,
    )
    .join("");
}

export function renderChat(hasGroup: boolean, messages: DashMessage[]): string {
  if (!hasGroup) return `<div class="empty">Select a group on the left.</div>`;
  if (!messages.length) {
    return `<div class="empty">No messages yet. Invite members, then wait for webhooks.</div>`;
  }
  let lastDay = "";
  const parts: string[] = [];
  for (const m of messages) {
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
      ${out ? "" : `<div class="who">${esc(m.push_name || shortSender(m.sender))}</div>`}
      <div class="text">${esc(m.body || "")}${typeTag}</div>
      <div class="meta-line">${esc(formatTime(m.at))}</div>
    </div>`);
  }
  return parts.join("");
}

export function dashboardPage(opts: {
  sig?: string;
  gsig?: string;
  groups: GroupRow[];
  selectedId: string | null;
  messages: DashMessage[];
  notice?: string;
  error?: string;
}): string {
  const selected = opts.groups.find((g) => g.group_id === opts.selectedId) ?? null;
  const sidebar = renderSidebar(opts.groups, opts.selectedId);
  const chat = renderChat(Boolean(selected), opts.messages);

  return shell(
    "Dashboard",
    `${opts.notice ? `<p class="flash ok">${esc(opts.notice)}</p>` : ""}
     ${opts.error ? `<p class="flash error">${esc(opts.error)}</p>` : ""}
     <div class="dash">
       <section class="pane">
         <div class="pane-head"><h2>Groups</h2><a class="btn" href="/groups">Manage</a></div>
         <div class="group-list" id="sidebar">${sidebar}</div>
       </section>
       <section class="pane">
         <div class="pane-head">
           <h2>${esc(selected?.subject || "Messages")}</h2>
           <span class="muted">${selected ? esc(selected.group_id) : ""}</span>
         </div>
         <div class="chat-body" id="chat">${chat}</div>
         ${
           selected
             ? `<form class="composer" method="post" action="/api/groups/send">
                  <input type="hidden" name="group_id" value="${esc(selected.group_id)}" />
                  <input type="hidden" name="redirect" value="/dashboard?group=${encodeURIComponent(selected.group_id)}" />
                  <input name="text" placeholder="Send to group…" required autocomplete="off" />
                  <button class="btn" type="submit">Send</button>
                </form>`
             : ""
         }
       </section>
     </div>
     <script>
       const selected = ${JSON.stringify(opts.selectedId || "")};
       let sig = ${JSON.stringify(opts.sig || "")};
       let gsig = ${JSON.stringify(opts.gsig || "")};
       async function poll() {
         try {
           const q = new URLSearchParams({ group: selected, sig, gsig });
           const res = await fetch("/api/dashboard/live?" + q.toString());
           const data = await res.json();
           if (!data.changed) return;
           sig = data.sig; gsig = data.gsig;
           if (data.sidebar) document.getElementById("sidebar").innerHTML = data.sidebar;
           if (data.chat) {
             const el = document.getElementById("chat");
             el.innerHTML = data.chat;
             el.scrollTop = el.scrollHeight;
           }
         } catch {}
       }
       setInterval(poll, 2500);
       const chat = document.getElementById("chat");
       if (chat) chat.scrollTop = chat.scrollHeight;
     </script>`,
    appNav,
    true,
  );
}
