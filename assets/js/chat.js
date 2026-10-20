(function () {
  if (document.body.getAttribute("data-page") !== "chat") return;
  const S = AureliaStore;
  const UI = AureliaUI;
  const layout = document.getElementById("chat-layout");
  const listEl = document.getElementById("chat-people");
  const thread = document.getElementById("thread");
  let active = UI.qs("with") || "";
  const emojis = ["😊", "🌿", "☕", "✨", "🎶", "📚", "🌙", "💛", "📷", "🚶", "🍽️", "💬"];

  function ensure(profileId) {
    let created = null;
    S.update((s) => {
      created = s.conversations.find((c) => c.profileId === profileId);
      if (!created) {
        created = { id: "c" + Date.now(), profileId: profileId, unread: 0, messages: [] };
        s.conversations.unshift(created);
      }
    });
    return S.get().conversations.find((c) => c.profileId === profileId);
  }

  if (active) ensure(active);

  function filtered() {
    const q = document.getElementById("chat-search").value.trim().toLowerCase();
    return S.get().conversations.filter((c) => {
      const p = S.findProfile(c.profileId);
      if (!p || S.get().blocks.includes(p.id)) return false;
      if (!q) return true;
      return (p.name + " " + p.city).toLowerCase().includes(q);
    });
  }

  function renderList() {
    const items = filtered();
    listEl.innerHTML = items.length ? items.map((c) => {
      const p = S.findProfile(c.profileId);
      const last = c.messages[c.messages.length - 1];
      return "<button type='button' class='chat-item" + (p.id === active ? " is-active" : "") + "' data-open='" + p.id + "'>" +
        "<span class='avatar" + (p.online ? " online" : "") + "'>" + UI.img(p.photos[0], "", "") + "</span>" +
        "<span class='grow'><strong>" + UI.esc(p.name) + "</strong><div class='ellipsis muted'>" + UI.esc(last ? last.text : "Start the conversation") + "</div></span>" +
        (c.unread ? "<span class='unread-pill'>" + c.unread + "</span>" : "") + "</button>";
    }).join("") : "<div class='empty-state'><p>No conversations match.</p></div>";
    layout.classList.toggle("is-thread", !!active && window.innerWidth < 992);
  }

  function renderThread() {
    if (!active) {
      thread.innerHTML = "<div class='empty-state m-auto'><i class='bi bi-chat-heart'></i><h2>Choose a conversation</h2><p>Messages here are sample data plus anything you type. Nothing is delivered to a server.</p></div>";
      return;
    }
    const p = S.findProfile(active);
    const convo = S.get().conversations.find((c) => c.profileId === active);
    if (!p || !convo) return;
    S.update((s) => {
      const row = s.conversations.find((c) => c.profileId === active);
      if (row) row.unread = 0;
    });
    UI.countBadges();
    thread.innerHTML =
      "<header class='thread-head'><button class='icon-btn d-lg-none' type='button' id='back-chats' aria-label='Back to conversations'><i class='bi bi-arrow-left'></i></button>" +
      UI.img(p.photos[0], "", "avatar") +
      "<div class='grow'><strong>" + UI.esc(p.name) + "</strong> " + UI.verifiedBadge(p.verified) + "<div class='help'>" + (p.online ? "Online now" : UI.esc(p.lastActive)) + " · " + UI.esc(p.city) + "</div></div>" +
      "<a class='icon-btn' href='calls.html?state=outgoing&kind=voice&with=" + p.id + "' aria-label='Voice call'><i class='bi bi-telephone'></i></a>" +
      "<a class='icon-btn' href='calls.html?state=outgoing&kind=video&with=" + p.id + "' aria-label='Video call'><i class='bi bi-camera-video'></i></a>" +
      "<div class='dropdown'><button class='icon-btn' type='button' data-bs-toggle='dropdown' aria-label='Conversation actions'><i class='bi bi-three-dots'></i></button>" +
      "<ul class='dropdown-menu dropdown-menu-end'><li><button class='dropdown-item' type='button' id='report-chat'>Report</button></li><li><button class='dropdown-item' type='button' id='block-chat'>Block</button></li></ul></div></header>" +
      "<div class='bubbles' id='bubbles'>" + convo.messages.map(bubble).join("") + "<div class='typing' id='typing' hidden><i></i><i></i><i></i></div></div>" +
      "<form class='composer' id='composer'><button class='icon-btn' type='button' id='emoji-btn' aria-label='Insert emoji'><i class='bi bi-emoji-smile'></i></button>" +
      "<button class='icon-btn' type='button' id='attach-btn' aria-label='Attachment demo'><i class='bi bi-paperclip'></i></button>" +
      "<label class='visually-hidden' for='msg'>Message</label><input class='form-control' id='msg' placeholder='Write a message' autocomplete='off'>" +
      "<button class='btn btn-coral' type='submit'>Send</button></form>" +
      "<div class='emoji-pop surface' id='emoji-pop' hidden>" + emojis.map((e) => "<button type='button' class='icon-btn' data-emoji='" + e + "'>" + e + "</button>").join("") + "</div>";
    const box = document.getElementById("bubbles");
    box.scrollTop = box.scrollHeight;
    if (convo.messages.length) {
      const typing = document.getElementById("typing");
      typing.hidden = false;
      setTimeout(() => { typing.hidden = true; }, 1200);
    }
    document.getElementById("back-chats").addEventListener("click", () => {
      active = "";
      renderList();
      renderThread();
    });
    document.getElementById("composer").addEventListener("submit", send);
    document.getElementById("emoji-btn").addEventListener("click", () => {
      document.getElementById("emoji-pop").hidden = !document.getElementById("emoji-pop").hidden;
    });
    document.getElementById("emoji-pop").addEventListener("click", (e) => {
      const b = e.target.closest("[data-emoji]");
      if (!b) return;
      document.getElementById("msg").value += b.getAttribute("data-emoji");
      document.getElementById("msg").focus();
    });
    document.getElementById("attach-btn").addEventListener("click", () => {
      UI.toast("Demo only. Files are not uploaded or sent.", "info");
    });
    document.getElementById("report-chat").addEventListener("click", () => UI.toast("Demo report saved locally. No moderator was notified.", "info"));
    document.getElementById("block-chat").addEventListener("click", async () => {
      const ok = await UI.confirmAction({ title: "Block " + p.name + "?", body: "They will leave your demo inbox.", confirm: "Block" });
      if (!ok) return;
      S.update((s) => { if (!s.blocks.includes(p.id)) s.blocks.push(p.id); });
      active = "";
      renderList();
      renderThread();
      UI.toast("Blocked in this demo.", "success");
    });
  }

  function bubble(m) {
    return "<div class='bubble " + (m.from === "me" ? "me" : "") + "'><div>" + UI.esc(m.text) + "</div><time>" + UI.esc(m.time) + "</time></div>";
  }

  function stamp() {
    return new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }

  function send(e) {
    e.preventDefault();
    const input = document.getElementById("msg");
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    S.update((s) => {
      const row = s.conversations.find((c) => c.profileId === active);
      row.messages.push({ from: "me", text: text, time: stamp() });
    });
    renderThread();
    const typing = document.getElementById("typing");
    if (typing) typing.hidden = false;
    setTimeout(() => {
      const reply = AureliaData.replies[Math.floor(Math.random() * AureliaData.replies.length)];
      S.update((s) => {
        const row = s.conversations.find((c) => c.profileId === active);
        if (row) row.messages.push({ from: "them", text: reply, time: stamp() });
      });
      renderThread();
    }, 900);
  }

  listEl.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-open]");
    if (!btn) return;
    active = btn.getAttribute("data-open");
    renderList();
    renderThread();
  });
  document.getElementById("chat-search").addEventListener("input", renderList);
  renderList();
  renderThread();
})();
