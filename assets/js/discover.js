(function () {
  if (document.body.getAttribute("data-page") !== "discover") return;
  const S = AureliaStore;
  const UI = AureliaUI;
  const stage = document.getElementById("discover-stage");
  let view = "card";
  let deckIndex = 0;

  const lang = document.getElementById("f-language");
  lang.innerHTML = "<option value=''>Any language</option>" + AureliaData.languages.map((l) => "<option>" + UI.esc(l) + "</option>").join("");
  const preset = UI.qs("q");
  if (preset) document.getElementById("f-q").value = preset;

  function filters() {
    return {
      q: document.getElementById("f-q").value.trim().toLowerCase(),
      gender: document.getElementById("f-gender").value,
      min: Number(document.getElementById("f-min").value),
      max: Number(document.getElementById("f-max").value),
      distance: Number(document.getElementById("f-distance").value),
      verified: document.getElementById("f-verified").checked,
      language: lang.value,
      connection: document.getElementById("f-connection").value
    };
  }

  function distanceKm(label) {
    const n = parseInt(label, 10);
    return Number.isFinite(n) ? n : 999;
  }

  function list() {
    const f = filters();
    const state = S.get();
    return AureliaData.profiles.filter((p) => {
      if (state.blocks.includes(p.id)) return false;
      if (f.gender && p.gender !== f.gender) return false;
      if (p.age < f.min || p.age > f.max) return false;
      if (distanceKm(p.distance) > f.distance) return false;
      if (f.verified && !p.verified) return false;
      if (f.language && !p.languages.includes(f.language)) return false;
      if (f.connection && p.connection !== f.connection) return false;
      if (f.q) {
        const blob = (p.name + " " + p.city + " " + p.country + " " + p.job + " " + p.interests.join(" ")).toLowerCase();
        if (!blob.includes(f.q)) return false;
      }
      return true;
    });
  }

  function undecided(items) {
    const state = S.get();
    return items.filter((p) => !state.likes.includes(p.id) && !state.passes.includes(p.id) && !state.saved.includes(p.id));
  }

  function paint() {
    const items = list();
    document.getElementById("result-count").textContent = items.length + " profiles";
    if (view === "grid") {
      stage.innerHTML = items.length ? "<div class='profile-grid'>" + items.map(gridCard).join("") + "</div>" : empty();
      return;
    }
    const pile = undecided(items);
    if (!pile.length) {
      stage.innerHTML = empty("You have responded to everyone in this filter. Switch to grid view to revisit them.");
      return;
    }
    deckIndex = Math.min(deckIndex, pile.length - 1);
    stage.innerHTML = hero(pile[deckIndex]);
  }

  function empty(msg) {
    return "<div class='surface empty-state'><i class='bi bi-compass'></i><h2>No profiles in this view</h2><p>" + UI.esc(msg || "Try a wider age range or clear the search.") + "</p></div>";
  }

  function chips(list) {
    return list.map((item) => "<span class='chip' style='pointer-events:none'>" + UI.esc(item) + "</span>").join("");
  }

  function hero(p) {
    const state = S.get();
    return "<article class='stage-card' data-id='" + p.id + "'><div class='mask-frame'>" +
      UI.img(p.photos[0], "Public masked preview of " + p.name, "hero-photo") +
      "<div class='mask-overlay'></div></div>" +
      "<div class='shade'><div class='d-flex gap-2 flex-wrap align-items-center'>" + UI.verifiedBadge(p.verified) + "<span class='badge-status badge-open'>" + p.compatibility + "% compatible</span></div>" +
      "<h2>" + UI.esc(p.name) + ", " + p.age + "</h2>" +
      "<p class='meta'>" + UI.esc(p.city + ", " + p.country) + " · " + UI.esc(p.distance) + "<br>" + UI.esc(p.languages.join(", ")) + " · " + UI.esc(p.occupation) + (p.gender === "Woman" && p.maritalStatus ? " · " + UI.esc(p.maritalStatus) : "") + "</p>" +
      "<p>" + UI.esc(p.why) + "</p><div class='chip-grid mb-5'>" + chips(p.interests.slice(0, 4)) + "</div></div>" +
      "<div class='stage-actions'>" +
      "<button class='round-action' type='button' data-act='pass' aria-label='Pass'><i class='bi bi-x-lg'></i></button>" +
      "<button class='round-action save' type='button' data-act='save' aria-label='Save'><i class='bi bi-star" + (state.saved.includes(p.id) ? "-fill" : "") + "'></i></button>" +
      "<a class='round-action' href='profile.html?id=" + p.id + "' aria-label='View full profile'><i class='bi bi-person'></i></a>" +
      "<button class='round-action like' type='button' data-act='like' aria-label='Like'><i class='bi bi-heart-fill'></i></button>" +
      "</div></article>";
  }

  function gridCard(p) {
    const state = S.get();
    const mark = state.likes.includes(p.id) ? "Liked" : state.passes.includes(p.id) ? "Passed" : state.saved.includes(p.id) ? "Saved" : p.compatibility + "%";
    return "<article class='surface profile-card'><a href='profile.html?id=" + p.id + "'><div class='thumb mask-frame'>" + UI.img(p.photos[0], "Masked public preview of " + p.name, "") + "<div class='mask-overlay'></div></div></a><div class='body'><strong>" + UI.esc(p.name) + ", " + p.age + "</strong><div class='muted'>" + UI.esc(p.city) + " · " + UI.esc(mark) + "</div><div class='d-flex gap-2 mt-2'><button class='btn btn-ghost' type='button' data-act='pass' data-id='" + p.id + "'>Pass</button><button class='btn btn-coral' type='button' data-act='like' data-id='" + p.id + "'>Like</button></div></div></article>";
  }

  function act(type, id) {
    const person = S.findProfile(id);
    if (!person) return;
    S.update((s) => {
      if (type === "like") {
        s.passes = s.passes.filter((x) => x !== id);
        if (!s.likes.includes(id)) s.likes.push(id);
      }
      if (type === "pass") {
        s.likes = s.likes.filter((x) => x !== id);
        if (!s.passes.includes(id)) s.passes.push(id);
      }
      if (type === "save") {
        if (s.saved.includes(id)) s.saved = s.saved.filter((x) => x !== id);
        else s.saved.push(id);
      }
    });
    if (type === "like") {
      const heart = document.createElement("div");
      heart.className = "heart-pop";
      heart.innerHTML = "<i class='bi bi-heart-fill'></i>";
      document.body.appendChild(heart);
      setTimeout(() => heart.remove(), 700);
      UI.toast("Like saved in this demo.", "success");
      if (person.likesYou) {
        document.getElementById("match-title").textContent = "You and " + person.name + " matched";
        document.getElementById("match-chat").href = "chat.html?with=" + person.id;
        bootstrap.Modal.getOrCreateInstance(document.getElementById("match-modal")).show();
      }
    }
    if (type === "pass") UI.toast("Passed. You can still find them in grid view.", "info");
    if (type === "save") UI.toast("Saved to this browser.", "success");
    paint();
  }

  stage.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const card = btn.closest("[data-id]");
    const id = btn.getAttribute("data-id") || (card && card.getAttribute("data-id"));
    act(btn.getAttribute("data-act"), id);
  });

  document.getElementById("filters").addEventListener("input", () => { deckIndex = 0; paint(); });
  document.getElementById("age-readout").textContent = document.getElementById("f-min").value + "–" + document.getElementById("f-max").value;
  document.getElementById("filters").addEventListener("input", () => {
    document.getElementById("age-readout").textContent = document.getElementById("f-min").value + "–" + document.getElementById("f-max").value;
    document.getElementById("dist-readout").textContent = document.getElementById("f-distance").value + " km";
  });
  document.querySelectorAll("[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      view = btn.getAttribute("data-view");
      document.querySelectorAll("[data-view]").forEach((el) => el.classList.toggle("btn-plum", el === btn));
      document.querySelectorAll("[data-view]").forEach((el) => el.classList.toggle("btn-ghost", el !== btn));
      paint();
    });
  });
  document.getElementById("open-filters").addEventListener("click", () => document.getElementById("filters").classList.add("is-open"));
  document.getElementById("close-filters").addEventListener("click", () => document.getElementById("filters").classList.remove("is-open"));

  document.addEventListener("keydown", (e) => {
    if (view !== "card") return;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
    const card = stage.querySelector("[data-id]");
    if (!card) return;
    if (e.key === "ArrowLeft") act("pass", card.getAttribute("data-id"));
    if (e.key === "ArrowRight") act("like", card.getAttribute("data-id"));
    if (e.key === "ArrowUp") act("save", card.getAttribute("data-id"));
  });

  stage.innerHTML = "<div class='skeleton' style='height:640px'></div>";
  setTimeout(paint, 500);
})();
