(function () {
  const form = document.getElementById("wizard-form");
  if (!form) return;
  const D = AureliaData;
  const UI = AureliaUI;
  const $ = (id) => document.getElementById(id);
  const stepError = $("step-error");
  const allSteps = [
    { id: "basic", label: "Basics" },
    { id: "earning", label: "Earning" },
    { id: "profile", label: "Profile" },
    { id: "preferences", label: "Preferences" },
    { id: "communication", label: "Talk" },
    { id: "photos", label: "Photos" },
    { id: "selfie", label: "Selfie" },
    { id: "review", label: "Review" }
  ];
  let index = 0;
  let emailVerified = false;
  let verifiedEmail = "";
  let photos = [null, null, null];
  let activePhoto = 0;
  let selfieStatus = "Not started";
  let selfieImage = "";
  let stream = null;
  let resendTimer = null;

  const dials = [
    ["India", "+91"], ["United States", "+1"], ["United Kingdom", "+44"], ["Portugal", "+351"],
    ["Singapore", "+65"], ["Japan", "+81"], ["Mexico", "+52"], ["Spain", "+34"],
    ["France", "+33"], ["United Arab Emirates", "+971"], ["Germany", "+49"], ["Canada", "+1"]
  ];
  $("phone-code").innerHTML = dials.map(([n, d]) => "<option value='" + d + "'>" + UI.esc(n + " " + d) + "</option>").join("");

  function chipBox(id, items, name) {
    $(id).innerHTML = items.map((item) =>
      "<button type='button' class='chip' data-chip='" + name + "' data-value='" + UI.esc(item) + "' aria-pressed='false'>" + UI.esc(item) + "</button>"
    ).join("");
  }
  chipBox("lang-chips", D.languages, "languages");
  chipBox("interest-chips", D.interests, "interests");
  chipBox("pref-country-chips", ["Anywhere"].concat(Object.keys(D.places)), "prefCountries");
  chipBox("pref-lang-chips", D.languages, "prefLanguages");
  chipBox("occ-pref-chips", ["Students", "Working professionals", "Business owners", "Freelancers", "Everyone"], "prefOccupations");

  function selectedChips(name) {
    return [...document.querySelectorAll("[data-chip='" + name + "'].is-selected")].map((el) => el.getAttribute("data-value"));
  }
  document.body.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-chip]");
    if (!chip) return;
    const name = chip.getAttribute("data-chip");
    if (name === "prefOccupations" && chip.getAttribute("data-value") === "Everyone") {
      document.querySelectorAll("[data-chip='prefOccupations']").forEach((el) => {
        el.classList.remove("is-selected");
        el.setAttribute("aria-pressed", "false");
      });
    }
    if (name === "prefOccupations" && chip.getAttribute("data-value") !== "Everyone") {
      const everyone = document.querySelector("[data-chip='prefOccupations'][data-value='Everyone']");
      if (everyone) {
        everyone.classList.remove("is-selected");
        everyone.setAttribute("aria-pressed", "false");
      }
    }
    if (name === "prefCountries" && chip.getAttribute("data-value") === "Anywhere") {
      document.querySelectorAll("[data-chip='prefCountries']").forEach((el) => {
        el.classList.remove("is-selected");
        el.setAttribute("aria-pressed", "false");
      });
    }
    const on = chip.classList.toggle("is-selected");
    chip.setAttribute("aria-pressed", on ? "true" : "false");
  });

  function syncChoices(scope) {
    (scope || document).querySelectorAll(".choice-card").forEach((card) => {
      const input = card.querySelector("input");
      if (!input) return;
      card.classList.toggle("is-selected", input.checked);
    });
  }
  document.body.addEventListener("change", (e) => {
    if (e.target.closest(".choice-card")) syncChoices(e.target.closest(".choice-grid") || document);
    if (e.target.name === "gender") {
      const note = $("gender-earn-note");
      if (note) {
        note.textContent = e.target.value === "Woman"
          ? "The earning program step is now included. You can join or skip it."
          : "The earning program step is included only when you select Woman.";
      }
      syncMarital();
      renderSteps();
    }
    if (e.target.id === "join-earn") $("payout-fields").hidden = !e.target.checked;
    if (e.target.id === "country") fillCities();
    if (e.target.id === "mask-toggle") $("mask-layer").style.display = e.target.checked ? "" : "none";
  });

  $("country").innerHTML = Object.keys(D.places).map((c) => "<option>" + UI.esc(c) + "</option>").join("");
  function fillCities() {
    const list = D.places[$("country").value] || [];
    $("city").innerHTML = list.map((c) => "<option>" + UI.esc(c) + "</option>").join("");
  }
  fillCities();

  function eligible() {
    const gender = document.querySelector("input[name='gender']:checked");
    return !!(gender && gender.value === "Woman");
  }
  function syncMarital() {
    const wrap = $("marital-wrap");
    if (wrap) wrap.hidden = !eligible();
  }
  syncMarital();
  function steps() { return allSteps.filter((s) => s.id !== "earning" || eligible()); }

  function renderSteps() {
    const list = steps();
    if (index >= list.length) index = list.length - 1;
    $("wizard-steps").innerHTML = list.map((step, i) =>
      "<li class='" + (i === index ? "is-current" : i < index ? "is-done" : "") + "'><span>" + (i + 1) + "</span>" + UI.esc(step.label) + "</li>"
    ).join("");
    document.querySelectorAll(".wizard-panel").forEach((panel) => {
      panel.hidden = panel.getAttribute("data-step") !== list[index].id;
    });
    $("wizard-bar").style.width = Math.round(((index + 1) / list.length) * 100) + "%";
    $("wizard-label").textContent = "Step " + (index + 1) + " of " + list.length + " · " + list[index].label;
    $("wiz-back").hidden = index === 0;
    $("wiz-next").hidden = list[index].id === "review";
    const heading = document.querySelector(".wizard-panel:not([hidden]) h1");
    if (heading) heading.focus && heading.setAttribute("tabindex", "-1");
  }

  function fail(message) {
    stepError.textContent = message;
    return false;
  }
  function clearError() { stepError.textContent = ""; return true; }

  function codeValue() {
    return [...document.querySelectorAll("#reg-otp input")].map((el) => el.value).join("");
  }

  function validate() {
    const id = steps()[index].id;
    if (id === "basic") {
      const email = $("email").value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Enter a valid email address.");
      if (!emailVerified || verifiedEmail !== email) return fail("Enter the demo code 482913 to verify this email. No message is sent.");
      if (!/^[0-9]{6,15}$/.test($("phone").value.trim())) return fail("Enter a phone number with 6 to 15 digits.");
      const age = UI.ageFromDob($("dob").value);
      if (age === null) return fail("Add your date of birth.");
      if (age < 18) return fail("Aurelia is for adults 18 and older.");
      const gender = document.querySelector("input[name='gender']:checked");
      if (!gender) return fail("Select Woman or Man.");
    }
    if (id === "earning" && $("join-earn").checked) {
      if ($("legal-name").value.trim().length < 3) return fail("Add the legal name you want on this demo payout profile.");
      if ($("bank-name").value.trim().length < 3) return fail("Add a fictional bank name. Aurelia Demo Bank is fine.");
      if (!/^[0-9]{9,18}$/.test($("account-number").value.trim())) return fail("Use a fake account number of 9 to 18 digits.");
      if (!/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test($("ifsc").value.trim())) return fail("Use an 11-character IFSC shape such as DEMO0001234. Do not use a real code.");
    }
    if (id === "profile") {
      if ($("display-name").value.trim().length < 2) return fail("Add a display name of at least 2 characters.");
      if (selectedChips("languages").length < 1) return fail("Select at least one language.");
      if (!$("education").value) return fail("Select an education option.");
      if (!document.querySelector("input[name='occupation']:checked")) return fail("Select an occupation.");
      if (eligible() && !$("marital").value) return fail("Select a marital status.");
      if ($("bio").value.trim().length < 10) return fail("Write a short bio of at least 10 characters.");
      if (selectedChips("interests").length < 3) return fail("Choose at least three interests.");
    }
    if (id === "preferences") {
      if (Number($("age-min").value) >= Number($("age-max").value)) return fail("The minimum age needs to be lower than the maximum.");
      if (selectedChips("prefCountries").length < 1) return fail("Choose Anywhere or at least one country.");
      if (selectedChips("prefLanguages").length < 1) return fail("Choose at least one preferred language.");
      if (selectedChips("prefOccupations").length < 1) return fail("Choose an occupation preference, including Everyone.");
      if (!document.querySelector("input[name='connection']:checked")) return fail("Select the kind of connection you want.");
    }
    if (id === "photos" && photos.filter(Boolean).length < 1) return fail("Add at least one photo, or use the sample portraits.");
    return clearError();
  }

  function go(next) {
    const list = steps();
    index = Math.max(0, Math.min(list.length - 1, next));
    clearError();
    renderSteps();
    if (list[index].id === "review") renderReview();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  $("wiz-next").addEventListener("click", () => { if (validate()) go(index + 1); });
  $("wiz-back").addEventListener("click", () => go(index - 1));
  $("skip-earn").addEventListener("click", () => {
    $("join-earn").checked = false;
    $("payout-fields").hidden = true;
    syncChoices();
    go(index + 1);
  });

  function startResend() {
    let left = 30;
    const btn = $("resend-code");
    btn.disabled = true;
    clearInterval(resendTimer);
    resendTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(resendTimer);
        btn.disabled = false;
        btn.textContent = "Resend demo code";
        return;
      }
      btn.innerHTML = "Resend in <span id='resend-count'>" + left + "</span>s";
    }, 1000);
  }
  $("send-code").addEventListener("click", () => {
    const email = $("email").value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Enter a valid email before requesting the demo code.");
    clearError();
    $("otp-box").hidden = false;
    emailVerified = false;
    startResend();
    UI.toast("Demo only. The code is 482913 and no email was sent.", "info");
  });
  $("resend-code").addEventListener("click", () => {
    document.querySelectorAll("#reg-otp input").forEach((el) => { el.value = ""; });
    emailVerified = false;
    startResend();
    UI.toast("Demo code is still 482913.", "info");
  });
  document.querySelectorAll("#reg-otp input").forEach((input, i, list) => {
    input.addEventListener("input", () => {
      input.value = input.value.replace(/\D/g, "").slice(0, 1);
      if (input.value && list[i + 1]) list[i + 1].focus();
      if (codeValue() === D.demoOtp) {
        emailVerified = true;
        verifiedEmail = $("email").value.trim();
        $("email-state").textContent = "Demo code accepted for " + verifiedEmail + ".";
      } else if (codeValue().length === 6) {
        emailVerified = false;
        $("email-state").textContent = "That does not match 482913.";
      }
    });
    input.addEventListener("paste", (e) => {
      const text = (e.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, 6);
      if (!text) return;
      e.preventDefault();
      text.split("").forEach((ch, n) => { if (list[n]) list[n].value = ch; });
      list[0].dispatchEvent(new Event("input"));
    });
  });

  function updateRanges() {
    let min = Number($("age-min").value);
    let max = Number($("age-max").value);
    if (min > max) { const t = min; min = max; max = t; }
    $("age-label").textContent = min + "–" + max;
    const dist = Number($("distance").value);
    $("distance-label").textContent = dist >= 500 ? "Anywhere nearby, up to 500 km" : dist + " km";
  }
  ["age-min", "age-max", "distance"].forEach((id) => $(id).addEventListener("input", updateRanges));
  updateRanges();

  function phrase(amount) {
    const code = $("currency").value;
    const symbol = D.currencies[code].symbol;
    const unit = $("rate-unit").selectedOptions[0].textContent;
    return "Illustrative potential: up to " + symbol + Number(amount || 0).toLocaleString("en-IN") + " " + unit;
  }
  function paintPhrases() {
    $("phrase-chat").textContent = phrase($("rate-chat").value);
    $("phrase-voice").textContent = phrase($("rate-voice").value);
    $("phrase-video").textContent = phrase($("rate-video").value);
  }
  ["currency", "rate-unit", "rate-chat", "rate-voice", "rate-video"].forEach((id) => $(id).addEventListener("input", paintPhrases));
  paintPhrases();
  $("name-count").textContent = "0";
  $("display-name").addEventListener("input", () => { $("name-count").textContent = String($("display-name").value.length); });
  $("bio").addEventListener("input", () => { $("bio-count").textContent = String($("bio").value.length); });

  function paintPhoto() {
    const src = photos[activePhoto] || "assets/img/placeholder.svg";
    $("original-preview").src = src;
    $("masked-preview").src = src;
    $("upload-grid").innerHTML = [0, 1, 2].map((i) => {
      const ready = !!photos[i];
      return "<article class='surface upload-card" + (i === activePhoto ? " is-selected" : "") + "' data-slot='" + i + "'>" +
        "<div class='frame'>" + (ready ? "<img alt='Photo slot " + (i + 1) + "' src='" + photos[i] + "'>" : "<div class='d-grid h-100' style='place-items:center'><i class='bi bi-image'></i></div>") + "</div>" +
        "<strong>Photo " + (i + 1) + (i === 0 ? " · Primary" : "") + "</strong>" +
        "<p class='help mb-2'>" + (ready ? "Ready" : "Empty") + "</p>" +
        "<div class='d-flex gap-1 flex-wrap'>" +
        "<label class='btn btn-soft btn-sm mb-0'>Upload<input class='visually-hidden' type='file' accept='image/*' data-file='" + i + "'></label>" +
        (ready ? "<button class='btn btn-ghost btn-sm' type='button' data-remove='" + i + "'>Remove</button>" : "") +
        "</div></article>";
    }).join("");
  }
  $("upload-grid").addEventListener("click", (e) => {
    const slot = e.target.closest("[data-slot]");
    if (slot && !e.target.closest("input,button,label")) activePhoto = Number(slot.getAttribute("data-slot"));
    const remove = e.target.closest("[data-remove]");
    if (remove) {
      photos[Number(remove.getAttribute("data-remove"))] = null;
    }
    paintPhoto();
  });
  $("upload-grid").addEventListener("change", async (e) => {
    const input = e.target.closest("[data-file]");
    if (!input || !input.files[0]) return;
    try {
      photos[Number(input.getAttribute("data-file"))] = await UI.compressImage(input.files[0]);
      activePhoto = Number(input.getAttribute("data-file"));
      paintPhoto();
      UI.toast("Photo added to the private preview.", "success");
    } catch (err) {
      UI.toast("That image could not be previewed.", "danger");
    }
  });
  $("use-samples").addEventListener("click", () => {
    const pool = D.profiles[0].photos;
    photos = [pool[0], pool[1], pool[2]];
    activePhoto = 0;
    paintPhoto();
    UI.toast("Sample portraits loaded. They are still marked private versus masked.", "info");
  });
  paintPhoto();

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      UI.toast("This browser does not expose a camera API.", "warning");
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      const video = $("selfie-video");
      video.srcObject = stream;
      video.hidden = false;
      $("camera-idle").hidden = true;
      $("selfie-still").hidden = true;
      $("capture-selfie").hidden = false;
      $("start-selfie").hidden = true;
      setStatus("Not started");
    } catch (err) {
      UI.toast("Camera permission was not granted. You can still continue or simulate a status.", "warning");
    }
  }
  function stopCamera() {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
  function setStatus(status) {
    selfieStatus = status;
    $("selfie-status").textContent = status;
  }
  $("start-selfie").addEventListener("click", startCamera);
  $("capture-selfie").addEventListener("click", () => {
    const video = $("selfie-video");
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 480;
    canvas.height = video.videoHeight || 640;
    canvas.getContext("2d").drawImage(video, 0, 0);
    selfieImage = canvas.toDataURL("image/jpeg", 0.72);
    $("selfie-still").src = selfieImage;
    $("selfie-still").hidden = false;
    video.hidden = true;
    $("capture-selfie").hidden = true;
    $("retake-selfie").hidden = false;
    $("submit-selfie").hidden = false;
    stopCamera();
  });
  $("retake-selfie").addEventListener("click", () => {
    selfieImage = "";
    $("retake-selfie").hidden = true;
    $("submit-selfie").hidden = true;
    startCamera();
  });
  $("submit-selfie").addEventListener("click", () => {
    setStatus("Pending review");
    UI.toast("Demo only: status set to Pending review. No reviewer received this selfie.", "info");
  });
  document.querySelectorAll("[data-sim-status]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setStatus(btn.getAttribute("data-sim-status"));
      UI.toast("Demo status updated to " + selfieStatus + ".", "info");
    });
  });

  function val(id) { return $(id).value.trim(); }
  function radio(name) {
    const el = document.querySelector("input[name='" + name + "']:checked");
    return el ? el.value : "";
  }
  function snapshot() {
    return {
      source: "user",
      email: val("email"),
      phoneCode: $("phone-code").value,
      phone: val("phone"),
      dob: $("dob").value,
      gender: radio("gender"),
      genderCustom: "",
      eligibleDemo: eligible(),
      earningJoined: eligible() && $("join-earn").checked,
      legalName: val("legal-name"),
      bankName: val("bank-name"),
      accountNumber: val("account-number"),
      ifsc: val("ifsc").toUpperCase(),
      displayName: val("display-name"),
      country: $("country").value,
      city: $("city").value,
      languages: selectedChips("languages"),
      education: $("education").value,
      occupation: radio("occupation"),
      maritalStatus: eligible() ? $("marital").value : "",
      bio: val("bio"),
      interests: selectedChips("interests"),
      ageMin: Number($("age-min").value),
      ageMax: Number($("age-max").value),
      distance: Number($("distance").value),
      prefCountries: selectedChips("prefCountries"),
      prefLanguages: selectedChips("prefLanguages"),
      prefEducation: $("pref-education").value,
      prefOccupations: selectedChips("prefOccupations"),
      connectionType: radio("connection"),
      chat: $("willing-chat").checked,
      voice: $("willing-voice").checked,
      video: $("willing-video").checked,
      photos: photos.filter(Boolean),
      selfieStatus: selfieStatus,
      selfieImage: selfieImage,
      maskOn: $("mask-toggle").checked,
      termsAccepted: $("accept-terms").checked,
      rates: {
        currency: $("currency").value,
        unit: $("rate-unit").value,
        chat: Number($("rate-chat").value),
        voice: Number($("rate-voice").value),
        video: Number($("rate-video").value)
      }
    };
  }

  function renderReview() {
    const p = snapshot();
    const age = UI.ageFromDob(p.dob);
    const earn = p.gender !== "Woman" ? "Not included. This program is only for women." : p.earningJoined ? "Enrolled in the demo program" : "Skipped for now";
    const rows = [
      ["Basics", "basic", p.email + " · " + p.phoneCode + " " + p.phone + " · Age " + age + " · " + p.gender],
      ["Earning program", "earning", earn],
      ["Profile", "profile", p.displayName + " · " + p.city + ", " + p.country + " · " + p.occupation + (p.gender === "Woman" && p.maritalStatus ? " · " + p.maritalStatus : "")],
      ["Preferences", "preferences", p.connectionType + " · ages " + Math.min(p.ageMin, p.ageMax) + "–" + Math.max(p.ageMin, p.ageMax) + " · " + p.distance + " km"],
      ["Communication", "communication", [p.chat && "Chat", p.voice && "Voice", p.video && "Video"].filter(Boolean).join(", ") || "None selected"],
      ["Photos", "photos", p.photos.length + " private photo(s). Public view uses the mask mockup."],
      ["Selfie", "selfie", p.selfieStatus + " — demo status only"]
    ];
    $("review-mount").innerHTML = rows.map(([title, step, body]) =>
      "<article class='member-row'><div class='grow'><strong>" + UI.esc(title) + "</strong><div class='muted'>" + UI.esc(body) + "</div></div>" +
      (step === "earning" && p.gender !== "Woman" ? "" : "<button type='button' class='btn btn-ghost' data-edit='" + step + "'>Edit</button>") + "</article>"
    ).join("") + "<div class='upload-grid mt-3'>" + p.photos.map((src, i) =>
      "<figure class='surface upload-card'><div class='frame mask-frame'><img alt='Masked public preview " + (i + 1) + "' src='" + src + "'><div class='mask-overlay'></div></div><figcaption class='help mt-2'>Public masked preview</figcaption></figure>"
    ).join("") + "</div>";
  }
  $("review-mount").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-edit]");
    if (!btn) return;
    const id = btn.getAttribute("data-edit");
    const list = steps();
    const found = list.findIndex((s) => s.id === id);
    if (found >= 0) go(found);
  });

  $("complete-profile").addEventListener("click", () => {
    if (!$("accept-terms").checked) return fail("Accept the sample terms to finish the demo profile.");
    const data = snapshot();
    if (UI.ageFromDob(data.dob) < 18) return fail("You need to be 18 or older.");
    const ok = AureliaStore.update((s) => {
      s.profile = data;
      s.session = { email: data.email, guest: false, sample: false };
      s.settings.voice = data.voice;
      s.settings.video = data.video;
      s.rates = data.rates;
      if (!data.earningJoined) {
        s.earnings = { total: 0, pending: 0, available: 0, chats: 0, voice: 0, video: 0 };
      }
    });
    if (!ok && ok !== undefined) {
      /* update always returns state */
    }
    if (!AureliaStore.save()) {
      UI.toast("The profile was too large for browser storage. Try fewer photos.", "danger");
      return;
    }
    clearError();
    stopCamera();
    $("wizard-app").hidden = true;
    $("success").hidden = false;
  });

  const maxDob = new Date();
  maxDob.setFullYear(maxDob.getFullYear() - 18);
  $("dob").max = maxDob.toISOString().slice(0, 10);
  syncChoices();
  renderSteps();
})();
