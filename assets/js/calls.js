(function () {
  if (document.body.getAttribute("data-page") !== "calls") return;
  const S = AureliaStore;
  const UI = AureliaUI;
  const root = document.getElementById("call-root");
  let stateName = UI.qs("state") || "incoming";
  let kind = UI.qs("kind") || "video";
  let withId = UI.qs("with") || "p7";
  let seconds = 0;
  let timer = null;
  let stream = null;
  let masked = true;
  let muted = false;
  let cameraOff = false;
  let speaker = true;

  function person() { return S.findProfile(withId) || AureliaData.profiles[0]; }
  function stopTimer() { clearInterval(timer); timer = null; }
  function stopCam() { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; }
  function clock() {
    const m = String(Math.floor(seconds / 60)).padStart(2, "0");
    const s = String(seconds % 60).padStart(2, "0");
    return m + ":" + s;
  }
  function setRoute(next, nextKind) {
    stateName = next;
    if (nextKind) kind = nextKind;
    const url = "calls.html?state=" + stateName + "&kind=" + kind + "&with=" + withId;
    history.replaceState(null, "", url);
    if (stateName === "video" || stateName === "voice") startTimer();
    else stopTimer();
    if (stateName !== "video") stopCam();
    render();
  }
  function startTimer() {
    stopTimer();
    timer = setInterval(() => {
      seconds += 1;
      const el = document.getElementById("duration");
      if (el) el.textContent = clock();
    }, 1000);
  }

  function controls(which) {
    if (which === "incoming") {
      return "<button class='btn btn-danger-soft' type='button' data-go='ended' data-end='declined'>Decline</button><button class='btn btn-coral' type='button' data-go='accept'>Accept</button>";
    }
    if (which === "outgoing") {
      return "<button class='btn btn-ghost' type='button' data-go='ended' data-end='cancelled'>Cancel</button><button class='btn btn-coral' type='button' data-go='accept'>They answered (demo)</button>";
    }
    if (which === "ended" || which === "missed") {
      return "<button class='btn btn-coral' type='button' data-go='outgoing'>Call back</button><a class='btn btn-ghost' href='chat.html?with=" + person().id + "'>Message</a>";
    }
    return "<button class='icon-btn' type='button' data-mute aria-label='Mute'><i class='bi bi-" + (muted ? "mic-mute" : "mic") + "'></i></button>" +
      "<button class='icon-btn' type='button' data-speaker aria-label='Speaker'><i class='bi bi-volume-" + (speaker ? "up" : "mute") + "'></i></button>" +
      (kind === "video" ? "<button class='icon-btn' type='button' data-cam aria-label='Camera'><i class='bi bi-camera-video" + (cameraOff ? "-off" : "") + "'></i></button><button class='icon-btn' type='button' data-flip aria-label='Switch camera'><i class='bi bi-arrow-repeat'></i></button><button class='icon-btn' type='button' data-mask aria-label='Toggle mask demo'>" + (masked ? "Mask on" : "Mask off") + "</button>" : "") +
      "<button class='btn btn-danger-soft' type='button' data-go='ended' data-end='ended'>End call</button>";
  }

  async function pipCamera() {
    stopCam();
    const pip = document.getElementById("pip-video");
    if (!pip || cameraOff) return;
    if (!navigator.mediaDevices) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      pip.srcObject = stream;
      pip.hidden = false;
      const img = document.getElementById("pip-img");
      if (img) img.hidden = true;
    } catch (err) {
      UI.toast("Camera preview needs permission. A still image is shown instead.", "info");
    }
  }

  function render() {
    const p = person();
    const titles = {
      incoming: "Incoming " + kind + " call",
      outgoing: "Calling…",
      voice: "Voice call",
      video: "Video call",
      missed: "Missed " + kind + " call",
      ended: "Call ended"
    };
    const active = stateName === "voice" || stateName === "video";
    root.innerHTML = "<div class='call-stage'>" +
      "<div class='policy'>Recording policy: this demo does not record calls. It also cannot reliably prevent screenshots, screen recording, or a camera outside the app.</div>" +
      (stateName === "video" ? "<img class='remote' alt='Video preview of " + UI.esc(p.name) + "' src='" + p.photos[0] + "'>" + (masked ? "<div class='mask-overlay' style='height:34%'></div>" : "") : "") +
      "<div class='text-center position-relative' style='z-index:2;padding:2rem'>" +
      (stateName === "video" ? "" : UI.img(p.photos[0], "", "avatar lg")) +
      "<h2>" + UI.esc(p.name) + "</h2><p>" + UI.esc(titles[stateName] || "Call") + (p.verified ? " · Verified profile" : "") + "</p>" +
      "<p id='conn'>" + (active ? "Connection status: Good" : stateName === "outgoing" ? "Connection status: Calling" : stateName === "missed" ? "No answer" : "Demo call screen") + "</p>" +
      (active ? "<p id='duration'>" + clock() + "</p>" : "") +
      "<div class='dropdown d-inline-block'><button class='btn btn-ghost' type='button' data-bs-toggle='dropdown' style='color:#fff;border-color:rgba(255,255,255,.4)'>Safety</button><ul class='dropdown-menu'><li><button class='dropdown-item' type='button' id='call-report'>Report</button></li><li><button class='dropdown-item' type='button' id='call-block'>Block</button></li><li><button class='dropdown-item' type='button' id='call-policy'>Recording policy</button></li></ul></div></div>" +
      (stateName === "video" ? "<div class='pip'>" + UI.img(S.profile().photos && S.profile().photos[0] || "assets/img/placeholder.svg", "Your preview", "") .replace("<img ", "<img id='pip-img' ") + "<video id='pip-video' autoplay playsinline muted hidden></video>" + (masked ? "<div class='mask-overlay'></div>" : "") + "</div>" : "") +
      "<div class='call-controls'>" + controls(stateName) + "</div></div>";

    if (stateName === "video" && !cameraOff) pipCamera();
    const report = document.getElementById("call-report");
    if (report) report.onclick = () => UI.toast("Demo report noted during the call preview.", "info");
    const block = document.getElementById("call-block");
    if (block) block.onclick = () => {
      S.update((s) => { if (!s.blocks.includes(p.id)) s.blocks.push(p.id); });
      UI.toast("Blocked in this demo.", "success");
      setRoute("ended");
    };
    const policy = document.getElementById("call-policy");
    if (policy) policy.onclick = () => UI.toast("This preview cannot block screenshots, screen recording, or external cameras.", "info");
  }

  document.getElementById("call-switch").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-state]");
    if (!btn) return;
    seconds = 0;
    setRoute(btn.getAttribute("data-state"), btn.getAttribute("data-kind") || kind);
  });
  root.addEventListener("click", async (e) => {
    const go = e.target.closest("[data-go]");
    if (go) {
      const next = go.getAttribute("data-go") === "accept" ? (kind === "voice" ? "voice" : "video") : go.getAttribute("data-go");
      if (go.getAttribute("data-go") === "accept") seconds = 0;
      setRoute(next);
      return;
    }
    if (e.target.closest("[data-mute]")) { muted = !muted; UI.toast(muted ? "Microphone muted in the preview." : "Microphone on in the preview.", "info"); render(); }
    if (e.target.closest("[data-speaker]")) { speaker = !speaker; UI.toast(speaker ? "Speaker on." : "Speaker off.", "info"); render(); }
    if (e.target.closest("[data-cam]")) { cameraOff = !cameraOff; if (cameraOff) stopCam(); render(); }
    if (e.target.closest("[data-mask]")) { masked = !masked; render(); }
    if (e.target.closest("[data-flip]")) {
      UI.toast("Switch camera is shown as a control. This preview keeps the current camera.", "info");
    }
  });

  if (stateName === "voice" || stateName === "video") startTimer();
  render();
  window.addEventListener("beforeunload", stopCam);
})();
