(function () {
  if (document.body.getAttribute("data-page") !== "admin") return;
  const S = AureliaStore;
  const UI = AureliaUI;
  let section = location.hash.replace("#", "") || "overview";
  let query = "";
  let status = "all";
  let sort = "name";
  let page = 1;
  const pageSize = 6;

  function users() {
    let rows = S.get().adminUsers.slice();
    if (query) {
      const q = query.toLowerCase();
      rows = rows.filter((u) => (u.name + u.email + u.city).toLowerCase().includes(q));
    }
    if (status !== "all") rows = rows.filter((u) => u.status === status || u.verified === status);
    rows.sort((a, b) => {
      if (sort === "reports") return b.reports - a.reports;
      if (sort === "joined") return a.joined.localeCompare(b.joined);
      return a.name.localeCompare(b.name);
    });
    return rows;
  }

  function pager(total) {
    const pages = Math.max(1, Math.ceil(total / pageSize));
    if (page > pages) page = pages;
    let html = "<div class='pager mt-3'>";
    for (let i = 1; i <= pages; i++) {
      html += "<button type='button' class='btn btn-ghost' data-page='" + i + "'" + (i === page ? " aria-current='page'" : "") + ">" + i + "</button>";
    }
    return html + "</div>";
  }

  function table(rows) {
    return "<div class='table-wrap desktop-table'><table class='table align-middle'><thead><tr><th><button class='btn btn-ghost btn-sm' type='button' data-sort='name'>Name</button></th><th>City</th><th><button class='btn btn-ghost btn-sm' type='button' data-sort='joined'>Joined</button></th><th>Status</th><th>Verification</th><th><button class='btn btn-ghost btn-sm' type='button' data-sort='reports'>Reports</button></th><th></th></tr></thead><tbody>" +
      rows.map((u) => "<tr><td>" + UI.esc(u.name) + "<div class='help'>" + UI.esc(u.email) + "</div></td><td>" + UI.esc(u.city) + "</td><td>" + UI.esc(u.joined) + "</td><td>" + UI.statusBadge(u.status) + "</td><td>" + UI.statusBadge(u.verified) + "</td><td>" + u.reports + "</td><td><button class='btn btn-soft btn-sm' type='button' data-user='" + u.id + "'>View</button></td></tr>").join("") +
      "</tbody></table></div><div class='mobile-cards'>" + rows.map((u) => "<article class='surface pad'><strong>" + UI.esc(u.name) + "</strong><div class='help'>" + UI.esc(u.email) + "</div><div class='mt-2'>" + UI.statusBadge(u.status) + " " + UI.statusBadge(u.verified) + "</div><button class='btn btn-soft btn-sm mt-2' type='button' data-user='" + u.id + "'>View</button></article>").join("") + "</div>";
  }

  function render() {
    const all = S.get().adminUsers;
    const openReports = S.get().reports.filter((r) => r.status === "Open" || r.status === "Reviewing").length;
    const pendingPay = S.get().payouts.filter((p) => p.status === "Pending").length;
    document.querySelectorAll("[data-admin-link]").forEach((el) => el.classList.toggle("is-active", el.getAttribute("data-admin-link") === section));
    document.querySelectorAll("[data-admin-panel]").forEach((el) => { el.hidden = el.getAttribute("data-admin-panel") !== section; });
    document.getElementById("metric-members").textContent = String(all.length);
    document.getElementById("metric-verified").textContent = String(all.filter((u) => u.verified === "Verified").length);
    document.getElementById("metric-reports").textContent = String(openReports);
    document.getElementById("metric-payouts").textContent = String(pendingPay);

    const queue = all.filter((u) => u.verified === "Pending review" || u.verified === "Action required");
    document.getElementById("verify-queue").innerHTML = queue.length ? queue.map((u) => rowAction(u, "verified")).join("") : "<p class='muted'>Queue is clear in this demo.</p>";
    document.getElementById("moderation-list").innerHTML = S.get().moderation.map((m) =>
      "<article class='member-row'><div class='grow'><strong>" + UI.esc(m.name) + "</strong> · " + UI.esc(m.item) + "<div class='muted'>" + UI.esc(m.note) + "</div></div>" + UI.statusBadge(m.status) +
      (m.status === "Needs review" ? "<button class='btn btn-ghost' type='button' data-mod='" + m.id + "'>Mark cleared</button>" : "") + "</article>"
    ).join("");
    document.getElementById("report-list").innerHTML = S.get().reports.map((r) =>
      "<article class='member-row'><div class='grow'><strong>" + UI.esc(r.target) + "</strong><div class='muted'>" + UI.esc(r.reason) + " · " + UI.esc(r.reporter) + " · " + UI.esc(r.date) + "</div></div>" + UI.statusBadge(r.status) +
      (r.status === "Open" || r.status === "Reviewing" ? "<button class='btn btn-ghost' type='button' data-dismiss='" + r.id + "'>Dismiss</button>" : "") + "</article>"
    ).join("");
    const filtered = users();
    const slice = filtered.slice((page - 1) * pageSize, page * pageSize);
    document.getElementById("user-table").innerHTML = (slice.length ? table(slice) : "<div class='empty-state'><p>No demo members match.</p></div>") + pager(filtered.length);
    const earners = all.filter((u) => u.earning);
    document.getElementById("earn-list").innerHTML = earners.map((u) => "<div class='member-row'><span class='grow'><strong>" + UI.esc(u.name) + "</strong><div class='muted'>" + UI.esc(u.city) + " · " + UI.esc(u.gender) + "</div></span>" + UI.statusBadge(u.status) + "</div>").join("");
    document.getElementById("payout-table").innerHTML = "<div class='table-wrap'><table class='table'><thead><tr><th>ID</th><th>Amount</th><th>Account</th><th>Status</th><th></th></tr></thead><tbody>" +
      S.get().payouts.map((p) => "<tr><td>" + UI.esc(p.id) + "</td><td>" + S.money(p.amount) + "</td><td>" + UI.esc(p.account) + "</td><td>" + UI.statusBadge(p.status) + "</td><td>" +
        (p.status === "Pending" ? "<button class='btn btn-soft btn-sm' type='button' data-pay='" + p.id + "' data-next='Paid'>Mark paid</button> <button class='btn btn-ghost btn-sm' type='button' data-pay='" + p.id + "' data-next='Rejected'>Reject</button>" : "") +
        "</td></tr>").join("") + "</tbody></table></div>";
    const maxCalls = 80;
    const activityHtml = [
      ["Messages today", 64],
      ["Voice calls", 18],
      ["Video calls", 9],
      ["New profiles", 7]
    ].map(([label, n]) => "<div class='bar-row'><span style='width:120px'>" + label + "</span><div class='bar'><span style='width:" + Math.round(n / maxCalls * 100) + "%'></span></div><strong>" + n + "</strong></div>").join("") +
      "<p class='help mt-2'>Sample activity for the admin theme. These counts are not live.</p>";
    document.getElementById("activity").innerHTML = activityHtml;
    document.getElementById("activity-panel").innerHTML = activityHtml;
  }

  function rowAction(u) {
    return "<article class='member-row'><div class='grow'><strong>" + UI.esc(u.name) + "</strong><div class='muted'>" + UI.esc(u.city) + "</div></div>" + UI.statusBadge(u.verified) +
      "<button class='btn btn-soft' type='button' data-verify='" + u.id + "'>Approve</button></article>";
  }

  async function openUser(id) {
    const u = S.get().adminUsers.find((row) => row.id === id);
    if (!u) return;
    document.getElementById("drawer-body").innerHTML =
      "<p class='eyebrow'>Demo member</p><h2>" + UI.esc(u.name) + "</h2><p>" + UI.esc(u.email) + "</p><p>" + UI.esc(u.city) + " · Joined " + UI.esc(u.joined) + "</p><p>Gender on file: " + UI.esc(u.gender) + ". Earning enrollment: " + (u.earning ? "enrolled" : "not enrolled") + ". This demo offers that program to women.</p><p>" + UI.statusBadge(u.status) + " " + UI.statusBadge(u.verified) + "</p>" +
      "<div class='d-flex gap-2 flex-wrap'><button class='btn btn-coral' type='button' id='approve-user'>Approve verification</button><button class='btn btn-danger-soft' type='button' id='suspend-user'>Suspend</button><button class='btn btn-ghost' type='button' id='restore-user'>Restore active</button></div>" +
      "<p class='demo-note mt-3'>These buttons change only the local admin table.</p>";
    bootstrap.Modal.getOrCreateInstance(document.getElementById("user-modal")).show();
    document.getElementById("approve-user").onclick = () => changeUser(u.id, { verified: "Verified", status: "Active" }, "Verification approved in the demo table.");
    document.getElementById("suspend-user").onclick = async () => {
      const ok = await UI.confirmAction({ title: "Suspend " + u.name + "?", body: "This updates the fictional admin record only.", confirm: "Suspend demo user" });
      if (ok) changeUser(u.id, { status: "Suspended" }, "Demo user suspended locally.");
    };
    document.getElementById("restore-user").onclick = () => changeUser(u.id, { status: "Active" }, "Demo user marked active.");
  }

  function changeUser(id, patch, message) {
    S.update((s) => {
      const row = s.adminUsers.find((u) => u.id === id);
      if (row) Object.assign(row, patch);
    });
    UI.toast(message, "success");
    bootstrap.Modal.getOrCreateInstance(document.getElementById("user-modal")).hide();
    render();
  }

  document.getElementById("admin-nav").addEventListener("click", (e) => {
    const link = e.target.closest("[data-admin-link]");
    if (!link) return;
    section = link.getAttribute("data-admin-link");
    history.replaceState(null, "", "#" + section);
    render();
  });
  document.getElementById("admin-search").addEventListener("input", (e) => { query = e.target.value.trim(); page = 1; render(); });
  document.getElementById("admin-status").addEventListener("change", (e) => { status = e.target.value; page = 1; render(); });
  document.body.addEventListener("click", async (e) => {
    const user = e.target.closest("[data-user]");
    if (user) return openUser(user.getAttribute("data-user"));
    const sortBtn = e.target.closest("[data-sort]");
    if (sortBtn) { sort = sortBtn.getAttribute("data-sort"); render(); return; }
    const pg = e.target.closest("[data-page]");
    if (pg && e.target.closest("#user-table")) { page = Number(pg.getAttribute("data-page")); render(); return; }
    const verify = e.target.closest("[data-verify]");
    if (verify) {
      const ok = await UI.confirmAction({ title: "Approve verification?", body: "Marks this fictional member verified.", confirm: "Approve", note: "No real identity was checked." });
      if (ok) changeUser(verify.getAttribute("data-verify"), { verified: "Verified" }, "Moved to Verified in the demo queue.");
    }
    const mod = e.target.closest("[data-mod]");
    if (mod) {
      S.update((s) => { const row = s.moderation.find((m) => m.id === mod.getAttribute("data-mod")); if (row) row.status = "Cleared"; });
      UI.toast("Moderation item cleared locally.", "success");
      render();
    }
    const dismiss = e.target.closest("[data-dismiss]");
    if (dismiss) {
      const ok = await UI.confirmAction({ title: "Dismiss report?", body: "The demo report status becomes Dismissed.", confirm: "Dismiss" });
      if (!ok) return;
      S.update((s) => { const row = s.reports.find((r) => r.id === dismiss.getAttribute("data-dismiss")); if (row) row.status = "Dismissed"; });
      UI.toast("Report dismissed in the demo.", "info");
      render();
    }
    const pay = e.target.closest("[data-pay]");
    if (pay) {
      const next = pay.getAttribute("data-next");
      const ok = await UI.confirmAction({ title: next === "Paid" ? "Mark payout paid?" : "Reject payout?", body: "This only changes the fictional ledger.", confirm: next, note: "No bank transfer is created." });
      if (!ok) return;
      S.update((s) => { const row = s.payouts.find((p) => p.id === pay.getAttribute("data-pay")); if (row) row.status = next; });
      UI.toast("Payout marked " + next + " in the demo.", "success");
      render();
    }
  });

  render();
})();
