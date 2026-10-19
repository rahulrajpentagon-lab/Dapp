(function () {
  if (document.body.getAttribute("data-page") !== "earnings") return;
  const S = AureliaStore;
  const UI = AureliaUI;
  const root = document.getElementById("earn-root");

  function render() {
    if (!S.enrolled()) {
      const woman = S.profile().gender === "Woman";
      root.innerHTML = "<div class='surface empty-state'><i class='bi bi-wallet2'></i><h1>Earning program</h1><p>" +
        (woman ? "You have not joined yet. Enrollment stays in this browser and does not move money." : "This program is available only for women. It appears during registration when Woman is selected.") +
        "</p>" + (woman ? "<a class='btn btn-coral' href='settings.html#earning'>Open enrollment</a>" : "") + "</div>";
      return;
    }
    const state = S.get();
    const e = state.earnings;
    const account = (S.profile().accountNumber || "000011112222").slice(-4);
    root.innerHTML =
      "<div class='demo-note mb-3'>All amounts on this page are fictional demo values. Requesting a payout does not move money.</div>" +
      "<div class='stat-grid four mb-3'>" +
      stat("Illustrative total", S.money(e.total)) + stat("Pending balance", S.money(e.pending)) + stat("Available balance", S.money(e.available)) +
      stat("Sessions", e.chats + " chats · " + e.voice + " voice · " + e.video + " video") + "</div>" +
      "<div class='split'>" +
      "<section class='surface pad'><h2 class='h4'>Transaction history</h2><div class='table-wrap desktop-table'><table class='table'><thead><tr><th>ID</th><th>Type</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead><tbody>" +
      state.transactions.map((t) => "<tr><td>" + UI.esc(t.id) + "</td><td>" + UI.esc(t.type) + "</td><td>" + S.money(t.amount) + "</td><td>" + UI.statusBadge(t.status) + "</td><td>" + UI.esc(t.date) + "</td></tr>").join("") +
      "</tbody></table></div><div class='mobile-cards'>" + state.transactions.map((t) => "<article class='surface pad'><strong>" + UI.esc(t.type) + "</strong><div>" + S.money(t.amount) + " · " + UI.statusBadge(t.status) + "</div><div class='help'>" + UI.esc(t.id) + " · " + UI.esc(t.date) + "</div></article>").join("") + "</div></section>" +
      "<section class='surface pad'><h2 class='h4'>Payout account</h2><p>Bank · " + UI.esc(S.profile().bankName || "Aurelia Demo Bank") + "</p><p>Account ending " + UI.esc(account) + "</p><p class='help'>The full number stays masked. This is sample data.</p>" +
      "<h2 class='h5'>Request a demo payout</h2><form id='payout-form'><label class='form-label' for='payout-amount'>Amount</label><input class='form-control' id='payout-amount' type='number' min='1' step='1' required><p class='field-error' id='payout-error'></p><button class='btn btn-coral mt-2' type='submit'>Request payout</button></form>" +
      "<h2 class='h5 mt-4'>Payout status</h2>" + state.payouts.map((p) => "<div class='member-row'><div class='grow'><strong>" + UI.esc(p.id) + "</strong><div class='muted'>" + S.money(p.amount) + " · " + UI.esc(p.requested) + "</div></div>" + UI.statusBadge(p.status) + "</div>").join("") +
      "</section></div>";
    document.getElementById("payout-form").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const amount = Number(document.getElementById("payout-amount").value);
      const err = document.getElementById("payout-error");
      if (!amount || amount < 1) { err.textContent = "Enter a demo amount greater than zero."; return; }
      if (amount > S.get().earnings.available) { err.textContent = "That is above the illustrative available balance."; return; }
      err.textContent = "";
      S.update((s) => {
        s.earnings.available -= amount;
        s.earnings.pending += amount;
        s.payouts.unshift({ id: "AU-" + Math.floor(2000 + Math.random() * 7000), amount: amount, status: "Pending", requested: "Today", account: "····" + account });
      });
      UI.toast("Demo payout marked pending. No transfer was made.", "success");
      render();
    });
  }
  function stat(label, value) {
    return "<article class='surface pad'><div class='help'>" + UI.esc(label) + "</div><strong>" + UI.esc(String(value)) + "</strong></article>";
  }
  render();
})();
