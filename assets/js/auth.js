(function () {
  const emailForm = document.getElementById("email-form");
  if (!emailForm) return;
  const otpForm = document.getElementById("otp-form");
  const inputs = [...document.querySelectorAll(".otp-row input")];
  let email = "";
  let timer = null;

  function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function startCountdown() {
    let left = 30;
    const btn = document.getElementById("resend");
    const count = document.getElementById("count");
    btn.disabled = true;
    count.textContent = "30";
    clearInterval(timer);
    timer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(timer);
        btn.disabled = false;
        btn.textContent = "Resend demo code";
        return;
      }
      btn.innerHTML = "Resend code in <span id='count'>" + left + "</span>s";
    }, 1000);
  }

  emailForm.addEventListener("submit", (e) => {
    e.preventDefault();
    email = document.getElementById("email").value.trim();
    const err = document.getElementById("email-error");
    if (!validEmail(email)) {
      err.textContent = "Enter a valid email address so we know where the demo code would go.";
      document.getElementById("email").classList.add("is-invalid");
      return;
    }
    err.textContent = "";
    document.getElementById("email").classList.remove("is-invalid");
    document.getElementById("email-label").textContent = email;
    document.getElementById("panel-email").hidden = true;
    document.getElementById("panel-otp").hidden = false;
    inputs[0].focus();
    startCountdown();
    AureliaUI.toast("Demo only: use code 482913. No email was sent.", "info");
  });

  document.getElementById("back-login").addEventListener("click", () => {
    document.getElementById("panel-otp").hidden = true;
    document.getElementById("panel-email").hidden = false;
    clearInterval(timer);
  });

  document.getElementById("resend").addEventListener("click", () => {
    inputs.forEach((input) => { input.value = ""; });
    startCountdown();
    AureliaUI.toast("Demo code is still 482913. Nothing was resent.", "info");
  });

  inputs.forEach((input, index) => {
    input.addEventListener("input", () => {
      input.value = input.value.replace(/\D/g, "").slice(0, 1);
      if (input.value && inputs[index + 1]) inputs[index + 1].focus();
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Backspace" && !input.value && inputs[index - 1]) inputs[index - 1].focus();
    });
    input.addEventListener("paste", (e) => {
      const text = (e.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, 6);
      if (!text) return;
      e.preventDefault();
      text.split("").forEach((ch, i) => { if (inputs[i]) inputs[i].value = ch; });
      inputs[Math.min(text.length, 5)].focus();
    });
  });

  otpForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const code = inputs.map((input) => input.value).join("");
    const err = document.getElementById("otp-error");
    if (code.length < 6) {
      err.textContent = "Enter all six digits. The demo code is 482913.";
      return;
    }
    if (code !== AureliaData.demoOtp) {
      err.textContent = "That code does not match the demo code 482913.";
      return;
    }
    err.textContent = "";
    AureliaStore.update((s) => {
      s.session = { email: email, guest: false, sample: s.profile && s.profile.source === "sample" };
      if (s.profile) s.profile.email = email;
    });
    AureliaUI.toast("Demo login complete. This did not verify a real inbox.", "success");
    window.location.href = "dashboard.html";
  });
})();
