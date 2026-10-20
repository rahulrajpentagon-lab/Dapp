(function () {
  if (document.body.getAttribute("data-page") !== "dashboard") return;
  const S = AureliaStore;
  const UI = AureliaUI;
  const me = S.profile();
  const state = S.get();
  const age = UI.ageFromDob(me.dob);
  document.getElementById("hello").textContent = "Hello, " + (me.displayName || "there");
  const place = me.city
    ? me.city + (me.country ? ", " + me.country : "") + (age ? " · " + age : "")
    : "Finish a profile to personalize this demo.";
  document.getElementById("hello-sub").textContent = (me.source === "sample" ? "Sample profile in this browser. " : "") + place;

  const checks = [me.displayName, me.bio && me.bio.length > 20, (me.photos || []).length >= 1, (me.interests || []).length >= 3, (me.languages || []).length, me.occupation, me.connectionType, me.selfieStatus === "Verified"];
  const pct = Math.round((checks.filter(Boolean).length / checks.length) * 100);
  const likes = (state.notifications || []).filter((n) => n.type === "like").length;
  const matches = (state.notifications || []).filter((n) => n.type === "match").length;
  const unread = state.conversations.reduce((sum, c) => sum + (c.unread || 0), 0);

  document.getElementById("dash-top").innerHTML =
    "<article class='surface pad'><p class='eyebrow'>Profile completion</p><h2>" + pct + "%</h2><div class='progress-thin' role='progressbar' aria-valuenow='" + pct + "' aria-valuemin='0' aria-valuemax='100'><span style='width:" + pct + "%'></span></div><p class='help mt-2'>Photos, bio, interests, preferences, and a verified demo status all count.</p><a href='settings.html#profile'>Edit profile</a></article>" +
    "<article class='surface pad'><p class='eyebrow'>Verification</p><h2 class='h3'>" + UI.esc(me.selfieStatus || "Not started") + "</h2><p>This label is stored locally. It is not an identity check.</p><a class='btn btn-soft' href='register.html'>Review selfie step</a></article>";

  document.getElementById("dash-stats").innerHTML = [
    [likes, "New likes", "notifications.html"],
    [matches, "Matches", "notifications.html"],
    [unread, "Unread chats", "chat.html"],
    [state.conversations.length, "Conversations", "chat.html"]
  ].map(([n, label, href]) => "<a class='surface pad' href='" + href + "'><strong class='display fs-2'>" + n + "</strong><div>" + label + "</div></a>").join("");

  const recommended = AureliaData.profiles.filter((p) => !state.passes.includes(p.id) && !state.blocks.includes(p.id)).slice(0, 4);
  document.getElementById("dash-rec").innerHTML = "<div class='d-flex justify-content-between align-items-end mb-2'><h2 class='h3 mb-0'>Daily recommended connections</h2><a href='discover.html'>See all</a></div><div class='profile-grid'>" +
    recommended.map((p) => card(p)).join("") + "</div>";

  const online = AureliaData.profiles.filter((p) => p.online && !state.blocks.includes(p.id)).slice(0, 5);
  const convos = state.conversations.slice(0, 4).map((c) => {
    const p = S.findProfile(c.profileId);
    if (!p) return "";
    const last = c.messages[c.messages.length - 1];
    return "<a class='convo-row' href='chat.html?with=" + p.id + "'>" + UI.img(p.photos[0], "", "avatar") + "<span class='grow'><strong>" + UI.esc(p.name) + "</strong><div class='ellipsis muted'>" + UI.esc(last ? last.text : "") + "</div></span></a>";
  }).join("");

  document.getElementById("dash-split").innerHTML =
    "<section class='surface pad'><h2 class='h4'>Recent conversations</h2>" + (convos || "<p class='muted'>No conversations yet.</p>") + "</section>" +
    "<section class='surface pad'><h2 class='h4'>Online members</h2>" + online.map((p) => "<a class='member-row' href='profile.html?id=" + p.id + "'><span class='avatar online'>" + UI.img(p.photos[0], "", "") + "</span><span class='grow'><strong>" + UI.esc(p.name) + "</strong><div class='muted'>" + UI.esc(p.city) + "</div></span>" + UI.verifiedBadge(p.verified) + "</a>").join("") + "</section>";

  const avail = document.getElementById("availability");
  avail.innerHTML = "<section class='surface pad'><h2 class='h4'>Communication availability</h2>" +
    toggle("Chat", "avail-chat", me.chat !== false) + toggle("Voice calls", "avail-voice", !!me.voice) + toggle("Video calls", "avail-video", !!me.video) +
    "<p class='help mb-0'>Changes apply to this demo profile only.</p></section>" +
    (S.enrolled()
      ? "<section class='surface pad'><p class='eyebrow'>Earning program · demo values</p><h2 class='h3'>" + S.money(state.earnings.total) + "</h2><p>Illustrative total. No money has moved.</p><a class='btn btn-coral' href='earnings.html'>Open earnings</a></section>"
      : (me.gender === "Woman"
        ? "<section class='surface pad'><h2 class='h4'>Earning program</h2><p>You can join from settings. Amounts stay fictional.</p><a href='settings.html#earning'>Review enrollment</a></section>"
        : "<section class='surface pad'><h2 class='h4'>Earning program</h2><p>This optional program is available only for women.</p></section>"));

  avail.querySelectorAll("input").forEach((input) => {
    input.addEventListener("change", () => {
      S.update((s) => {
        if (!s.profile) return;
        if (input.id === "avail-chat") s.profile.chat = input.checked;
        if (input.id === "avail-voice") { s.profile.voice = input.checked; s.settings.voice = input.checked; }
        if (input.id === "avail-video") { s.profile.video = input.checked; s.settings.video = input.checked; }
      });
      UI.toast("Availability updated in this browser.", "success");
    });
  });

  function toggle(label, id, on) {
    return "<label class='choice-card mb-2'><input type='checkbox' id='" + id + "'" + (on ? " checked" : "") + "><span>" + label + "</span></label>";
  }
  function card(p) {
    return "<a class='surface profile-card' href='profile.html?id=" + p.id + "'><div class='thumb mask-frame'>" + UI.img(p.photos[0], "Masked public preview of " + p.name, "") + "<div class='mask-overlay'></div></div><div class='body'><strong>" + UI.esc(p.name) + ", " + p.age + "</strong><div class='muted'>" + UI.esc(p.city) + " · " + p.compatibility + "% compatible</div></div></a>";
  }
})();
