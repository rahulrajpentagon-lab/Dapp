(function () {
  if (document.body.getAttribute("data-page") !== "settings") return;
  const S = AureliaStore;
  const UI = AureliaUI;
  const me = S.profile();

  function fill() {
    const set = (id, value) => { const el = document.getElementById(id); if (el && value != null) el.value = value; };
    set("s-name", me.displayName || "");
    set("s-bio", me.bio || "");
    set("s-city", me.city || "");
    set("s-country", me.country || "");
    set("s-education", me.education || "");
    set("s-occupation", me.occupation || "");
    set("s-marital", me.maritalStatus || "");
    set("s-email", me.email || S.get().session.email || "");
    set("s-phone", (me.phoneCode ? me.phoneCode + " " : "") + (me.phone || ""));
    const interests = document.getElementById("s-interests");
    if (interests) interests.innerHTML = AureliaData.interests.map((item) => {
      const on = (me.interests || []).includes(item);
      return "<button type='button' class='chip" + (on ? " is-selected" : "") + "' data-interest='" + UI.esc(item) + "' aria-pressed='" + on + "'>" + UI.esc(item) + "</button>";
    }).join("");
    document.getElementById("show-verified").checked = S.get().settings.showVerified !== false;
    document.getElementById("show-city").checked = S.get().settings.showCity !== false;
    document.getElementById("discovery").value = S.get().settings.discovery || "visible";
    document.getElementById("location-privacy").value = S.get().settings.location || "city";
    document.getElementById("chat-perm").value = S.get().settings.chatPerm || "matches";
    document.getElementById("set-voice").checked = !!S.get().settings.voice;
    document.getElementById("set-video").checked = !!S.get().settings.video;
    document.getElementById("mask-public").checked = S.get().settings.maskPublic !== false;
    document.getElementById("mask-strength").value = S.get().settings.maskStrength || 72;
    document.getElementById("mask-strength-label").textContent = document.getElementById("mask-strength").value;
    const notes = S.get().settings.notifications || {};
    document.querySelectorAll("[data-note]").forEach((el) => { el.checked = notes[el.getAttribute("data-note")] !== false; });
    document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
      const on = btn.getAttribute("data-theme-choice") === (S.get().theme || "light");
      btn.classList.toggle("is-selected", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const woman = me.gender === "Woman";
    const maritalField = document.getElementById("marital-field");
    if (maritalField) maritalField.hidden = !woman;
    const earn = document.getElementById("earn-toggle");
    if (earn) earn.checked = woman && !!me.earningJoined;
    const womenCopy = document.getElementById("earn-women-copy");
    const menCopy = document.getElementById("earn-men-copy");
    const joinWrap = document.getElementById("earn-join-wrap");
    const saveEarn = document.getElementById("save-earning");
    if (womenCopy) womenCopy.hidden = !woman;
    if (menCopy) menCopy.hidden = woman;
    if (joinWrap) joinWrap.hidden = !woman;
    if (saveEarn) saveEarn.hidden = !woman;
    renderBlocked();
    showPanel(location.hash.replace("#", "") || "profile");
  }

  function renderBlocked() {
    const mount = document.getElementById("blocked-list");
    const ids = S.get().blocks;
    if (!ids.length) {
      mount.innerHTML = "<div class='empty-state'><p>No blocked profiles in this demo.</p></div>";
      return;
    }
    mount.innerHTML = ids.map((id) => {
      const p = S.findProfile(id);
      const name = p ? p.name : id;
      return "<div class='member-row'><span class='grow'>" + UI.esc(name) + "</span><button class='btn btn-ghost' type='button' data-unblock='" + UI.esc(id) + "'>Unblock</button></div>";
    }).join("");
  }

  function showPanel(id) {
    const known = [...document.querySelectorAll("[data-panel]")].map((el) => el.getAttribute("data-panel"));
    if (!known.includes(id)) id = "profile";
    document.querySelectorAll("[data-panel]").forEach((el) => { el.hidden = el.getAttribute("data-panel") !== id; });
    document.querySelectorAll("[data-panel-link]").forEach((el) => el.classList.toggle("is-active", el.getAttribute("data-panel-link") === id));
    history.replaceState(null, "", "#" + id);
  }

  document.getElementById("settings-nav").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-panel-link]");
    if (!btn) return;
    showPanel(btn.getAttribute("data-panel-link"));
  });
  document.getElementById("s-interests").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-interest]");
    if (!chip) return;
    const on = chip.classList.toggle("is-selected");
    chip.setAttribute("aria-pressed", on ? "true" : "false");
  });
  document.getElementById("save-profile").addEventListener("click", () => {
    const name = document.getElementById("s-name").value.trim();
    const bio = document.getElementById("s-bio").value.trim();
    if (name.length < 2) return UI.toast("Display name needs at least 2 characters.", "warning");
    if (bio.length < 10) return UI.toast("Bio needs at least 10 characters.", "warning");
    const interests = [...document.querySelectorAll("#s-interests .chip.is-selected")].map((el) => el.getAttribute("data-interest"));
    S.update((s) => {
      s.profile = Object.assign({}, s.profile || {}, {
        displayName: name,
        bio: bio,
        city: document.getElementById("s-city").value.trim(),
        country: document.getElementById("s-country").value.trim(),
        education: document.getElementById("s-education").value,
        occupation: document.getElementById("s-occupation").value,
        maritalStatus: (s.profile && s.profile.gender === "Woman") ? document.getElementById("s-marital").value : "",
        interests: interests
      });
    });
    UI.syncChrome();
    UI.toast("Profile updated in this browser.", "success");
  });
  document.querySelectorAll("[data-save-privacy]").forEach((btn) => btn.addEventListener("click", () => {
    S.update((s) => {
      s.settings.showVerified = document.getElementById("show-verified").checked;
      s.settings.showCity = document.getElementById("show-city").checked;
      s.settings.discovery = document.getElementById("discovery").value;
      s.settings.location = document.getElementById("location-privacy").value;
      s.settings.chatPerm = document.getElementById("chat-perm").value;
      s.settings.voice = document.getElementById("set-voice").checked;
      s.settings.video = document.getElementById("set-video").checked;
      s.settings.maskPublic = document.getElementById("mask-public").checked;
      s.settings.maskStrength = Number(document.getElementById("mask-strength").value);
      if (s.profile) {
        s.profile.voice = s.settings.voice;
        s.profile.video = s.settings.video;
        s.profile.maskOn = s.settings.maskPublic;
      }
    });
    UI.toast("Privacy preferences saved locally.", "success");
  }));
  document.getElementById("mask-strength").addEventListener("input", () => {
    document.getElementById("mask-strength-label").textContent = document.getElementById("mask-strength").value;
  });
  document.getElementById("save-notes").addEventListener("click", () => {
    S.update((s) => {
      document.querySelectorAll("[data-note]").forEach((el) => {
        s.settings.notifications[el.getAttribute("data-note")] = el.checked;
      });
    });
    UI.toast("Notification preferences saved in this browser.", "success");
  });
  document.getElementById("blocked-list").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-unblock]");
    if (!btn) return;
    S.update((s) => { s.blocks = s.blocks.filter((id) => id !== btn.getAttribute("data-unblock")); });
    renderBlocked();
    UI.toast("Profile unblocked in this demo.", "success");
  });
  document.getElementById("save-password").addEventListener("click", () => {
    const a = document.getElementById("pass-new").value;
    const b = document.getElementById("pass-confirm").value;
    const err = document.getElementById("pass-error");
    if (a.length < 8) { err.textContent = "Use at least 8 characters for this demo check."; return; }
    if (a !== b) { err.textContent = "The new password and confirmation need to match."; return; }
    err.textContent = "";
    document.getElementById("pass-new").value = "";
    document.getElementById("pass-confirm").value = "";
    document.getElementById("pass-current").value = "";
    UI.toast("Demo only. No password was stored or changed on a server.", "info");
  });
  document.getElementById("deactivate").addEventListener("click", async () => {
    const ok = await UI.confirmAction({
      title: "Deactivate this demo account?",
      body: "Discovery can be paused and a banner will show. You can turn it back on here.",
      confirm: "Deactivate demo"
    });
    if (!ok) return;
    S.update((s) => { s.settings.deactivated = true; s.settings.discovery = "paused"; });
    UI.syncChrome();
    UI.toast("Demo account marked deactivated.", "warning");
  });
  document.getElementById("reactivate").addEventListener("click", () => {
    S.update((s) => { s.settings.deactivated = false; s.settings.discovery = "visible"; });
    UI.syncChrome();
    UI.toast("Demo account reactivated.", "success");
  });
  document.getElementById("delete-account").addEventListener("click", async () => {
    const typed = document.getElementById("delete-confirm").value.trim();
    if (typed !== "DELETE") {
      UI.toast("Type DELETE in the confirmation field first.", "warning");
      return;
    }
    const ok = await UI.confirmAction({
      title: "Delete demo account?",
      body: "This clears the local profile. It does not delete a real account.",
      confirm: "Delete demo data",
      note: "Likes and messages stored in this browser are also removed."
    });
    if (!ok) return;
    S.update((s) => {
      s.profile = null;
      s.session = { email: "", guest: true, sample: false };
      s.conversations = [];
      s.likes = [];
      s.settings.deactivated = false;
    });
    window.location.href = "index.html";
  });
  document.getElementById("save-earning").addEventListener("click", () => {
    const meNow = S.profile();
    if (meNow.gender !== "Woman") {
      UI.toast("The earning program is available only for women.", "warning");
      return;
    }
    const joined = document.getElementById("earn-toggle").checked;
    S.update((s) => {
      if (!s.profile) s.profile = Object.assign({}, AureliaData.sampleProfile);
      s.profile.eligibleDemo = true;
      s.profile.earningJoined = joined;
      if (!s.profile.bankName) s.profile.bankName = "Aurelia Demo Bank";
      if (!s.profile.accountNumber) s.profile.accountNumber = "000011112222";
    });
    UI.syncChrome();
    UI.toast(joined ? "Demo enrollment on. Earnings figures stay fictional." : "Demo enrollment off.", "success");
  });

  fill();
  window.addEventListener("hashchange", () => showPanel(location.hash.replace("#", "") || "profile"));
})();
