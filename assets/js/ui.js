window.AureliaUI = (function () {
  const Store = () => window.AureliaStore;

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));
  }

  function resolvedTheme(choice) {
    if (choice === "system") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return choice === "dark" ? "dark" : "light";
  }

  function applyTheme(choice) {
    document.documentElement.setAttribute("data-theme", resolvedTheme(choice));
    document.querySelectorAll("[data-theme-toggle] i").forEach((icon) => {
      const dark = document.documentElement.getAttribute("data-theme") === "dark";
      icon.className = dark ? "bi bi-sun" : "bi bi-moon-stars";
    });
    document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
      btn.classList.toggle("is-selected", btn.getAttribute("data-theme-choice") === choice);
      btn.setAttribute("aria-pressed", btn.getAttribute("data-theme-choice") === choice ? "true" : "false");
    });
  }

  function setTheme(choice) {
    Store().update((s) => {
      s.theme = choice;
    });
    applyTheme(choice);
  }

  function toast(message, type) {
    let root = document.getElementById("toasts");
    if (!root) {
      root = document.createElement("div");
      root.id = "toasts";
      root.className = "toast-stack";
      root.setAttribute("aria-live", "polite");
      root.setAttribute("aria-relevant", "additions");
      document.body.appendChild(root);
    }
    const item = document.createElement("div");
    item.className = "toast-item toast-" + (type || "info");
    item.innerHTML = "<span>" + esc(message) + "</span><button type='button' aria-label='Dismiss notification'>&times;</button>";
    item.querySelector("button").addEventListener("click", () => item.remove());
    root.appendChild(item);
    setTimeout(() => item.remove(), 4600);
  }

  function confirmAction(opts) {
    return new Promise((resolve) => {
      const wrap = document.createElement("div");
      wrap.className = "modal fade";
      wrap.tabIndex = -1;
      wrap.innerHTML =
        "<div class='modal-dialog modal-dialog-centered'>" +
        "<div class='modal-content'><div class='modal-header'><h2 class='modal-title fs-5'>" + esc(opts.title || "Please confirm") + "</h2>" +
        "<button type='button' class='btn-close' data-bs-dismiss='modal' aria-label='Close'></button></div>" +
        "<div class='modal-body'><p>" + esc(opts.body || "") + "</p>" +
        (opts.note ? "<p class='demo-note mb-0'>" + esc(opts.note) + "</p>" : "") +
        "</div><div class='modal-footer'>" +
        "<button type='button' class='btn btn-ghost' data-bs-dismiss='modal'>" + esc(opts.cancel || "Cancel") + "</button>" +
        "<button type='button' class='btn btn-coral' data-ok>" + esc(opts.confirm || "Confirm") + "</button>" +
        "</div></div></div>";
      document.body.appendChild(wrap);
      const modal = bootstrap.Modal.getOrCreateInstance(wrap);
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      wrap.querySelector("[data-ok]").addEventListener("click", () => {
        finish(true);
        modal.hide();
      });
      wrap.addEventListener("hidden.bs.modal", () => {
        finish(false);
        wrap.remove();
      });
      modal.show();
    });
  }

  function img(src, alt, className) {
    return "<img src=\"" + esc(src) + "\" alt=\"" + esc(alt) + "\" class=\"" + esc(className || "") + "\" loading=\"lazy\" onerror=\"this.onerror=null;this.src='assets/img/placeholder.svg'\">";
  }

  function initials(name) {
    return String(name || "A")
      .split(" ")
      .slice(0, 2)
      .map((p) => p[0] || "")
      .join("")
      .toUpperCase();
  }

  function statusBadge(status) {
    const key = String(status || "").toLowerCase().replace(/\s+/g, "-");
    return "<span class='badge-status badge-" + esc(key) + "'>" + esc(status) + "</span>";
  }

  function verifiedBadge(verified) {
    if (!verified) return "<span class='badge-status badge-not-started'>Unverified</span>";
    return "<span class='badge-verified'><i class='bi bi-patch-check-fill' aria-hidden='true'></i> Verified</span>";
  }

  function countBadges() {
    const state = Store().get();
    const chats = state.conversations.reduce((sum, c) => sum + (c.unread || 0), 0);
    const notes = state.notifications.filter((n) => !n.read).length;
    document.querySelectorAll("[data-badge='chat']").forEach((el) => {
      el.hidden = chats < 1;
      el.textContent = String(chats);
    });
    document.querySelectorAll("[data-badge='notes']").forEach((el) => {
      el.hidden = notes < 1;
      el.textContent = String(notes);
    });
    document.querySelectorAll("[data-badge-dot]").forEach((el) => {
      el.hidden = notes < 1;
    });
  }

  function syncChrome() {
    const state = Store().get();
    const me = Store().profile();
    applyTheme(state.theme || "light");
    document.body.classList.toggle("is-enrolled", Store().enrolled());
    document.body.classList.toggle("is-deactivated", !!(state.settings && state.settings.deactivated));
    document.querySelectorAll("[data-deactivated-banner]").forEach((el) => {
      el.hidden = !(state.settings && state.settings.deactivated);
    });
    document.querySelectorAll("[data-me-name]").forEach((el) => {
      el.textContent = me.displayName || "Member";
    });
    document.querySelectorAll("[data-me-avatar]").forEach((el) => {
      const src = (me.photos && me.photos[0]) || "assets/img/placeholder.svg";
      el.src = src;
      el.alt = "";
    });
    document.querySelectorAll("[data-side-earn-total]").forEach((el) => {
      el.textContent = Store().money(state.earnings.total);
    });
    const page = document.body.getAttribute("data-page");
    document.querySelectorAll("[data-nav]").forEach((el) => {
      const on = el.getAttribute("data-nav") === page;
      el.classList.toggle("is-active", on);
      if (on) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    });
    countBadges();
  }

  function bindChrome() {
    const siteNav = document.getElementById("site-nav");
    document.querySelectorAll("[data-nav-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!siteNav) return;
        const open = siteNav.classList.toggle("is-open");
        btn.setAttribute("aria-expanded", open ? "true" : "false");
      });
    });
    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
        setTheme(next);
        toast(next === "dark" ? "Dark theme on" : "Light theme on", "success");
      });
    });
    document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setTheme(btn.getAttribute("data-theme-choice"));
        toast("Theme preference saved in this browser", "success");
      });
    });
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.querySelector("[data-sidebar-close]");
    const open = () => {
      sidebar && sidebar.classList.add("is-open");
      if (backdrop) backdrop.hidden = false;
      document.body.classList.add("sidebar-open");
    };
    const close = () => {
      sidebar && sidebar.classList.remove("is-open");
      if (backdrop) backdrop.hidden = true;
      document.body.classList.remove("sidebar-open");
    };
    document.querySelectorAll("[data-sidebar-open]").forEach((btn) => btn.addEventListener("click", open));
    document.querySelectorAll("[data-sidebar-close]").forEach((btn) => btn.addEventListener("click", close));
    document.querySelectorAll("#sidebar a").forEach((a) => a.addEventListener("click", close));
    document.querySelectorAll("[data-reset]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const ok = await confirmAction({
          title: "Reset demo?",
          body: "This clears likes, messages, settings, and the sample profile stored in this browser.",
          confirm: "Reset demo",
          note: "Nothing is sent to a server."
        });
        if (!ok) return;
        Store().reset();
        toast("Demo data reset", "success");
        window.location.href = "index.html";
      });
    });
    document.querySelectorAll("[data-logout]").forEach((btn) => {
      btn.addEventListener("click", () => {
        Store().update((s) => {
          s.session = { email: "", guest: true, sample: false };
        });
        toast("Logged out of the demo session", "info");
        window.location.href = "login.html";
      });
    });
    const banner = document.getElementById("demo-banner");
    if (banner && sessionStorage.getItem("aurelia_banner_hidden") === "1") banner.hidden = true;
    document.querySelectorAll("[data-hide-banner]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sessionStorage.setItem("aurelia_banner_hidden", "1");
        if (banner) banner.hidden = true;
      });
    });
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      if (Store().get().theme === "system") applyTheme("system");
    });
  }

  function ageFromDob(dob) {
    if (!dob) return null;
    const born = new Date(dob);
    if (Number.isNaN(born.getTime())) return null;
    const now = new Date();
    let age = now.getFullYear() - born.getFullYear();
    const m = now.getMonth() - born.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < born.getDate())) age -= 1;
    return age;
  }

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read that image"));
      reader.onload = () => {
        const image = new Image();
        image.onload = () => {
          const max = 720;
          const scale = Math.min(1, max / Math.max(image.width, image.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));
          canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.72));
        };
        image.onerror = () => reject(new Error("Could not preview that image"));
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function qs(name) {
    return new URLSearchParams(window.location.search).get(name);
  }

  function init() {
    applyTheme(Store().get().theme || "light");
    bindChrome();
    syncChrome();
  }

  return {
    esc,
    toast,
    confirmAction,
    img,
    initials,
    statusBadge,
    verifiedBadge,
    setTheme,
    applyTheme,
    syncChrome,
    countBadges,
    ageFromDob,
    compressImage,
    qs,
    init
  };
})();

document.addEventListener("DOMContentLoaded", () => {
  if (window.AureliaUI) window.AureliaUI.init();
});
