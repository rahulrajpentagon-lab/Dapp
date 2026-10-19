(function () {
  if (document.body.getAttribute("data-page") !== "notifications") return;
  const S = AureliaStore;
  const UI = AureliaUI;
  let filter = "all";
  const icons = { like: "heart", match: "stars", message: "chat", verification: "patch-check", call: "camera-video", payout: "wallet2" };

  function render() {
    const items = S.get().notifications.filter((n) => filter === "all" || n.type === filter);
    const mount = document.getElementById("note-list");
    if (!items.length) {
      mount.innerHTML = "<div class='surface empty-state'><i class='bi bi-bell-slash'></i><h2>Nothing in this filter</h2><p>New likes, matches, messages, verification updates, calls, and payout notes will show here.</p><button class='btn btn-soft' type='button' id='restore-notes'>Restore demo alerts</button></div>";
      const restore = document.getElementById("restore-notes");
      if (restore) restore.onclick = () => {
        S.update((s) => { s.notifications = JSON.parse(JSON.stringify(AureliaData.notifications)); });
        UI.toast("Demo alerts restored.", "success");
        UI.countBadges();
        render();
      };
      return;
    }
    mount.innerHTML = items.map((n) =>
      "<article class='surface pad mb-2' style='" + (n.read ? "opacity:.72" : "") + "'><div class='d-flex gap-3 align-items-start'><i class='bi bi-" + (icons[n.type] || "bell") + "'></i><div class='grow'><div class='d-flex justify-content-between gap-2'><strong>" + UI.esc(n.title) + "</strong>" + (n.read ? "" : "<span class='badge-status badge-open'>Unread</span>") + "</div><p class='mb-1'>" + UI.esc(n.body) + "</p><div class='help'>" + UI.esc(n.time) + "</div><div class='d-flex gap-2 mt-2'><a class='btn btn-soft' href='" + UI.esc(n.href) + "'>Open</a>" + (n.read ? "" : "<button class='btn btn-ghost' type='button' data-read='" + n.id + "'>Mark as read</button>") + "</div></div></div></article>"
    ).join("");
  }

  document.getElementById("note-filters").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-filter]");
    if (!btn) return;
    filter = btn.getAttribute("data-filter");
    document.querySelectorAll("[data-filter]").forEach((el) => el.classList.toggle("btn-plum", el === btn));
    document.querySelectorAll("[data-filter]").forEach((el) => { if (el !== btn) el.classList.remove("btn-plum"), el.classList.add("btn-ghost"); });
    render();
  });
  document.getElementById("note-list").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-read]");
    if (!btn) return;
    S.update((s) => {
      const note = s.notifications.find((n) => n.id === btn.getAttribute("data-read"));
      if (note) note.read = true;
    });
    UI.countBadges();
    render();
  });
  document.getElementById("mark-all").addEventListener("click", () => {
    S.update((s) => s.notifications.forEach((n) => { n.read = true; }));
    UI.countBadges();
    UI.toast("All demo alerts marked read.", "success");
    render();
  });
  render();
})();
