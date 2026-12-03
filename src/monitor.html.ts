/** Tiny live monitor UI served at GET / */
export const monitorHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>WhatsApp Live Monitor</title>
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
    header {
      padding: 28px 24px 8px;
      max-width: 1100px;
      margin: 0 auto;
    }
    h1 {
      margin: 0;
      font-size: 1.6rem;
      letter-spacing: -0.02em;
    }
    h1 span { color: var(--accent); }
    p { color: var(--muted); margin: 8px 0 0; }
    main {
      max-width: 1100px;
      margin: 0 auto;
      padding: 16px 24px 40px;
      display: grid;
      gap: 16px;
      grid-template-columns: 280px 1fr;
    }
    @media (max-width: 800px) {
      main { grid-template-columns: 1fr; }
    }
    .card {
      background: color-mix(in srgb, var(--panel) 92%, black);
      border: 1px solid var(--line);
      border-radius: 14px;
      overflow: hidden;
    }
    .card h2 {
      margin: 0;
      padding: 14px 16px;
      font-size: 0.85rem;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted);
      border-bottom: 1px solid var(--line);
    }
    .list { max-height: 70vh; overflow: auto; }
    .row {
      padding: 12px 16px;
      border-bottom: 1px solid var(--line);
    }
    .row:last-child { border-bottom: 0; }
    .row.clickable { cursor: pointer; transition: background 0.15s ease; }
    .row.clickable:hover { background: #223149; }
    .row.active { background: #1e3348; outline: 1px solid color-mix(in srgb, var(--accent) 40%, transparent); }
    .name { font-weight: 600; }
    .meta { color: var(--muted); font-size: 0.8rem; margin-top: 4px; }
    .body { margin-top: 6px; white-space: pre-wrap; word-break: break-word; }
    .pill {
      display: inline-block;
      font-size: 0.7rem;
      padding: 2px 8px;
      border-radius: 999px;
      background: #243246;
      color: var(--muted);
      margin-right: 6px;
    }
    .inbound { border-left: 3px solid var(--accent); }
    .empty { padding: 24px 16px; color: var(--muted); }
    .lookup {
      display: flex;
      gap: 8px;
      padding: 12px 16px;
      border-bottom: 1px solid var(--line);
    }
    .lookup input {
      flex: 1;
      min-width: 0;
      border: 1px solid var(--line);
      background: #121a26;
      color: var(--text);
      border-radius: 8px;
      padding: 8px 10px;
      font: inherit;
    }
    .lookup button, .ghost {
      border: 1px solid var(--line);
      background: #243246;
      color: var(--text);
      border-radius: 8px;
      padding: 8px 12px;
      font: inherit;
      cursor: pointer;
    }
    .lookup button:hover, .ghost:hover { border-color: var(--accent); }
    .user-panel { display: none; }
    .user-panel.open { display: block; }
    .user-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      padding: 14px 16px;
      border-bottom: 1px solid var(--line);
    }
    .kv {
      display: grid;
      grid-template-columns: 140px 1fr;
      gap: 6px 12px;
      padding: 14px 16px;
      border-bottom: 1px solid var(--line);
      font-size: 0.9rem;
    }
    .kv dt { color: var(--muted); }
    .kv dd { margin: 0; word-break: break-word; }
    .error { color: #ff8f8f; padding: 12px 16px; }
  </style>
</head>
<body>
  <header>
    <h1>WhatsApp <span>Live</span> Monitor</h1>
     </header>
  <main>
    <section class="card">
      <h2>Conversations</h2>
      <form class="lookup" id="lookupForm">
        <input id="lookupInput" type="text" placeholder="User wa_id / phone" autocomplete="off" />
        <button type="submit">Get user</button>
      </form>
      <div id="conversations" class="list"><div class="empty">Loading…</div></div>
    </section>
    <div style="display:grid; gap:16px;">
      <section class="card user-panel" id="userPanel">
        <div class="user-head">
          <div>
            <h2 style="border:0;padding:0;">User data</h2>
            <div class="meta" id="userSubtitle">Select a conversation or look up a wa_id</div>
          </div>
          <button type="button" class="ghost" id="clearUser">Close</button>
        </div>
        <div id="userBody"></div>
      </section>
      <section class="card">
        <h2>Latest messages</h2>
        <div id="messages" class="list"><div class="empty">Loading…</div></div>
      </section>
    </div>
  </main>
  <script>
    let selectedWaId = null;
    let pauseRefresh = false;

    function esc(s) {
      return String(s ?? "").replace(/[&<>"']/g, (c) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[c]));
    }

    function renderUser(user) {
      const panel = document.getElementById("userPanel");
      const body = document.getElementById("userBody");
      const subtitle = document.getElementById("userSubtitle");
      panel.classList.add("open");
      selectedWaId = user.wa_id;
      subtitle.textContent = (user.contact_name || user.wa_id) + " · " + user.message_count + " messages";
      const msgs = (user.messages || []).slice(0, 20).map((m) => \`
        <div class="row \${esc(m.direction)}">
          <div>
            <span class="pill">\${esc(m.message_type)}</span>
            <span class="pill">\${esc(m.direction)}</span>
          </div>
          <div class="body">\${esc(m.body || "")}</div>
          <div class="meta">\${esc(m.wa_timestamp || m.created_at)}</div>
        </div>\`).join("") || '<div class="empty">No messages for this user.</div>';
      body.innerHTML = \`
        <dl class="kv">
          <dt>Name</dt><dd>\${esc(user.contact_name || "—")}</dd>
          <dt>WhatsApp ID</dt><dd>\${esc(user.wa_id)}</dd>
          <dt>Phone number ID</dt><dd>\${esc(user.phone_number_id || "—")}</dd>
          <dt>Business display #</dt><dd>\${esc(user.display_phone_number || "—")}</dd>
          <dt>First seen</dt><dd>\${esc(user.first_seen_at || "—")}</dd>
          <dt>Last message</dt><dd>\${esc(user.last_message_at || "—")}</dd>
          <dt>Message count</dt><dd>\${esc(user.message_count)}</dd>
        </dl>
        <h2>Recent from this user</h2>
        <div class="list">\${msgs}</div>\`;
    }

    async function loadUser(waId) {
      pauseRefresh = true;
      const panel = document.getElementById("userPanel");
      const body = document.getElementById("userBody");
      panel.classList.add("open");
      document.getElementById("userSubtitle").textContent = "Loading " + waId + "…";
      body.innerHTML = '<div class="empty">Fetching user data…</div>';
      try {
        const res = await fetch("/api/users/" + encodeURIComponent(waId));
        const data = await res.json();
        if (!res.ok) {
          selectedWaId = waId;
          body.innerHTML = '<div class="error">' + esc(data.error || "User not found") + '</div>';
          return;
        }
        renderUser(data);
      } catch (e) {
        body.innerHTML = '<div class="error">' + esc(e) + '</div>';
      } finally {
        pauseRefresh = false;
        refresh();
      }
    }

    async function refresh() {
      if (pauseRefresh) return;
      const [conv, msgs] = await Promise.all([
        fetch("/api/conversations").then((r) => r.json()),
        fetch("/api/messages?limit=80").then((r) => r.json()),
      ]);
      const cEl = document.getElementById("conversations");
      const mEl = document.getElementById("messages");
      if (!conv.length) {
        cEl.innerHTML = '<div class="empty">No conversations yet. Send a message to your WhatsApp Business number.</div>';
      } else {
        cEl.innerHTML = conv.map((c) => \`
          <div class="row clickable \${selectedWaId === c.wa_id ? "active" : ""}" data-wa-id="\${esc(c.wa_id)}">
            <div class="name">\${esc(c.contact_name || c.wa_id)}</div>
            <div class="meta">\${esc(c.wa_id)} · \${c.message_count} msgs</div>
          </div>\`).join("");
        cEl.querySelectorAll("[data-wa-id]").forEach((el) => {
          el.addEventListener("click", () => loadUser(el.getAttribute("data-wa-id")));
        });
      }
      if (!msgs.length) {
        mEl.innerHTML = '<div class="empty">Waiting for inbound webhooks…</div>';
      } else {
        mEl.innerHTML = msgs.map((m) => \`
          <div class="row clickable \${esc(m.direction)}" data-wa-id="\${esc(m.wa_id)}">
            <div>
              <span class="pill">\${esc(m.message_type)}</span>
              <span class="pill">\${esc(m.direction)}</span>
              <strong>\${esc(m.contact_name || m.wa_from || m.wa_id)}</strong>
            </div>
            <div class="body">\${esc(m.body || "")}</div>
            <div class="meta">\${esc(m.wa_timestamp || m.created_at)}</div>
          </div>\`).join("");
        mEl.querySelectorAll("[data-wa-id]").forEach((el) => {
          el.addEventListener("click", () => loadUser(el.getAttribute("data-wa-id")));
        });
      }
    }

    document.getElementById("lookupForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const waId = document.getElementById("lookupInput").value.trim();
      if (waId) loadUser(waId);
    });
    document.getElementById("clearUser").addEventListener("click", () => {
      selectedWaId = null;
      document.getElementById("userPanel").classList.remove("open");
      refresh();
    });

    refresh();
    setInterval(refresh, 3000);
  </script>
</body>
</html>`;
