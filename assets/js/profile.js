(function () {
  if (document.body.getAttribute("data-page") !== "profile") return;
  const S = AureliaStore;
  const UI = AureliaUI;
  const root = document.getElementById("profile-root");
  const mine = UI.qs("me") === "1";
  const person = mine ? null : S.findProfile(UI.qs("id") || "p1");
  if (!mine && !person) {
    root.innerHTML = "<div class='surface empty-state'><h1>Profile unavailable</h1><p>That demo member is not in the local set.</p><a class='btn btn-coral' href='discover.html'>Back to Discover</a></div>";
    return;
  }
  const me = S.profile();
  const state = S.get();
  const mask = mine ? (state.settings.maskPublic !== false) : true;
  const data = mine ? {
    id: "me",
    name: me.displayName || "You",
    age: UI.ageFromDob(me.dob) || "",
    city: state.settings.location === "hidden" ? "Location hidden" : state.settings.location === "country" ? (me.country || "") : ((me.city ? me.city + ", " : "") + (me.country || "")),
    country: me.country || "",
    languages: me.languages || [],
    education: me.education || "",
    gender: me.gender || "",
    occupation: me.occupation || "",
    job: me.occupation || "",
    maritalStatus: me.maritalStatus || "",
    bio: me.bio || "Add a short bio from Settings.",
    interests: me.interests || [],
    verified: me.selfieStatus === "Verified",
    compatibility: null,
    why: "This is your public preview. Email, phone, and original photos stay off this view.",
    connection: me.connectionType || "",
    photos: me.photos && me.photos.length ? me.photos : ["assets/img/placeholder.svg"],
    distance: me.distance ? "Prefers within " + me.distance + " km" : "",
    prefs: "Ages " + (me.ageMin || 18) + "–" + (me.ageMax || 70) + " · " + ((me.prefLanguages || []).join(", ") || "Any language")
  } : person;

  const photos = data.photos.map((src, i) =>
    "<figure class='" + (i === 0 ? "main" : "") + " mask-frame'>" + UI.img(src, "Masked public preview " + (i + 1) + " for " + data.name, "") +
    (mask ? "<div class='mask-overlay' style='opacity:" + ((state.settings.maskStrength || 72) / 100) + "'></div>" : "") + "</figure>"
  ).join("");

  root.innerHTML =
    "<div class='page-head'><div><p class='eyebrow'>" + (mine ? "Your public preview" : "Profile") + "</p><h1>" + UI.esc(data.name) + (data.age ? ", " + UI.esc(data.age) : "") + "</h1><p class='muted'>" + UI.esc(data.city) + (data.distance ? " · " + UI.esc(data.distance) : "") + "</p></div><div class='d-flex gap-2 flex-wrap'>" +
    (mine ? "<a class='btn btn-coral' href='settings.html#profile'>Edit profile</a>" : "<button class='btn btn-coral' type='button' id='like-btn'>Like</button><a class='btn btn-plum' href='chat.html?with=" + data.id + "'>Message</a>") +
    "</div></div>" +
    "<div class='gallery mb-3'>" + photos + "</div>" +
    "<p class='demo-note'>Public photos use a CSS mask mockup. Original uploads are not shown here. Exact addresses, phone numbers, and email addresses are omitted.</p>" +
    "<div class='split mt-3'>" +
    "<section class='surface pad'><h2>Biography</h2><p>" + UI.esc(data.bio) + "</p><h2 class='h4'>Interests</h2><div class='chip-grid'>" + (data.interests || []).map((i) => "<span class='chip' style='pointer-events:none'>" + UI.esc(i) + "</span>").join("") + "</div></section>" +
    "<section class='surface pad'><h2>Details</h2><p><strong>Languages</strong><br>" + UI.esc((data.languages || []).join(", ") || "—") + "</p><p><strong>Education</strong><br>" + UI.esc(data.education || "—") + "</p><p><strong>Occupation</strong><br>" + UI.esc(data.job || data.occupation || "—") + "</p>" + (data.gender === "Woman" ? "<p><strong>Marital status</strong><br>" + UI.esc(data.maritalStatus || "—") + "</p>" : "") + "<p><strong>Verification</strong><br>" + (data.verified ? UI.verifiedBadge(true) : UI.statusBadge(mine ? (me.selfieStatus || "Not started") : "Not started")) + "</p>" +
    (data.compatibility ? "<p><strong>Compatibility</strong><br>" + data.compatibility + "% · " + UI.esc(data.why) + "</p>" : "<p>" + UI.esc(data.why) + "</p>") +
    "<p class='mb-0'><strong>Looking for</strong><br>" + UI.esc(data.connection || "—") + (data.prefs ? "<br>" + UI.esc(data.prefs) : "") + "</p></section></div>" +
    (mine ? "" : "<div class='d-flex gap-2 mt-3'><button class='btn btn-ghost' type='button' id='report-btn'>Report</button><button class='btn btn-danger-soft' type='button' id='block-btn'>Block</button></div>");

  const like = document.getElementById("like-btn");
  if (like) like.addEventListener("click", () => {
    S.update((s) => { if (!s.likes.includes(data.id)) s.likes.push(data.id); });
    UI.toast(data.likesYou ? "It's a match in this demo." : "Like saved in this browser.", "success");
    if (data.likesYou) {
      const go = confirm("Demo match. Open messages?");
      if (go) window.location.href = "chat.html?with=" + data.id;
    }
  });
  const report = document.getElementById("report-btn");
  if (report) report.addEventListener("click", async () => {
    const ok = await UI.confirmAction({
      title: "Report this profile?",
      body: "Choose this when a demo profile breaks the sample guidelines. Reasons include fake profile, harassment, spam, or another concern.",
      confirm: "Submit demo report",
      note: "The report is stored only in this browser."
    });
    if (ok) UI.toast("Demo report noted. No moderator was notified.", "info");
  });
  const block = document.getElementById("block-btn");
  if (block) block.addEventListener("click", async () => {
    const ok = await UI.confirmAction({
      title: "Block " + data.name + "?",
      body: "They will disappear from Discover and chat in this demo.",
      confirm: "Block profile"
    });
    if (!ok) return;
    S.update((s) => { if (!s.blocks.includes(data.id)) s.blocks.push(data.id); });
    UI.toast("Blocked in this demo.", "success");
    window.location.href = "discover.html";
  });
})();
