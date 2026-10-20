const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");

const themeBoot = `<script>(function(){try{var s=JSON.parse(localStorage.getItem("aurelia_demo_v1")||"{}");var t=s.theme||"light";if(t==="system"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}document.documentElement.setAttribute("data-theme",t);}catch(e){}})();</script>`;

function head(title) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="robots" content="noindex">
  <link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,560;9..144,650&family=Manrope:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
  <link href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css" rel="stylesheet">
  <link rel="stylesheet" href="assets/css/aurelia.css">
  ${themeBoot}
</head>`;
}

function memberNav(activeNote) {
  return `<aside class="app-sidebar" id="sidebar" aria-label="Application">
      <a class="brand" href="dashboard.html"><span class="brand-mark" aria-hidden="true">A</span><span class="brand-name">Aurelia</span></a>
      <nav class="side-nav" aria-label="Primary">
        <a href="dashboard.html" data-nav="dashboard"><i class="bi bi-grid-1x2-fill"></i><span>Home</span></a>
        <a href="discover.html" data-nav="discover"><i class="bi bi-compass"></i><span>Discover</span></a>
        <a href="chat.html" data-nav="chat"><i class="bi bi-chat-heart"></i><span>Messages</span><em class="nav-badge" data-badge="chat" hidden>0</em></a>
        <a href="calls.html" data-nav="calls"><i class="bi bi-camera-video"></i><span>Calls</span></a>
        <a href="notifications.html" data-nav="notifications"><i class="bi bi-bell"></i><span>Alerts</span><em class="nav-badge" data-badge="notes" hidden>0</em></a>
        <a href="earnings.html" data-nav="earnings" data-earn-link><i class="bi bi-wallet2"></i><span>Earnings</span></a>
        <a href="settings.html" data-nav="settings"><i class="bi bi-sliders"></i><span>Settings</span></a>
      </nav>
      <div class="side-card" data-side-earn>
        <p class="eyebrow">Demo earnings</p>
        <strong data-side-earn-total>₹0</strong>
        <a href="earnings.html">View summary</a>
      </div>
      <div class="side-foot">
        <a href="admin.html"><i class="bi bi-shield-lock"></i><span>Admin demo</span></a>
        <button type="button" data-reset><i class="bi bi-arrow-counterclockwise"></i><span>Reset demo</span></button>
      </div>
    </aside>`;
}

function topbar() {
  return `<header class="topbar">
        <button type="button" class="icon-btn sidebar-toggle" data-sidebar-open aria-label="Open menu"><i class="bi bi-list"></i></button>
        <form class="top-search" role="search" action="discover.html" method="get">
          <label class="visually-hidden" for="global-q">Search members</label>
          <i class="bi bi-search" aria-hidden="true"></i>
          <input id="global-q" name="q" type="search" placeholder="Search members, cities, interests">
        </form>
        <div class="top-actions">
          <button type="button" class="icon-btn" data-theme-toggle aria-label="Switch color theme"><i class="bi bi-moon-stars"></i></button>
          <a class="icon-btn" href="notifications.html" aria-label="Notifications"><i class="bi bi-bell"></i><span class="dot" data-badge-dot hidden></span></a>
          <div class="dropdown">
            <button class="profile-chip" type="button" data-bs-toggle="dropdown" aria-expanded="false">
              <img data-me-avatar src="assets/img/placeholder.svg" alt="">
              <span data-me-name>Member</span>
            </button>
            <ul class="dropdown-menu dropdown-menu-end">
              <li><a class="dropdown-item" href="profile.html?me=1">My public profile</a></li>
              <li><a class="dropdown-item" href="settings.html">Settings</a></li>
              <li><a class="dropdown-item" href="admin.html">Admin demo</a></li>
              <li><hr class="dropdown-divider"></li>
              <li><button class="dropdown-item" type="button" data-logout>Log out</button></li>
            </ul>
          </div>
        </div>
      </header>
      <div class="demo-banner" id="demo-banner" role="status"><span>Frontend demo. Verification, messages, earnings, and payouts stay in this browser.</span><button class="btn btn-ghost btn-sm" type="button" data-hide-banner>Hide</button></div>
      <div class="deactivated-banner" data-deactivated-banner hidden>This demo account is deactivated. Reactivate it from Settings to pause the banner.</div>`;
}

function bottom() {
  return `<nav class="bottom-nav" aria-label="Mobile">
    <a href="dashboard.html" data-nav="dashboard"><i class="bi bi-grid-1x2-fill"></i><span>Home</span></a>
    <a href="discover.html" data-nav="discover"><i class="bi bi-compass"></i><span>Discover</span></a>
    <a href="chat.html" data-nav="chat"><i class="bi bi-chat-heart"></i><span>Chats</span></a>
    <a href="notifications.html" data-nav="notifications"><i class="bi bi-bell"></i><span>Alerts</span></a>
    <a href="settings.html" data-nav="settings"><i class="bi bi-person"></i><span>Profile</span></a>
  </nav>
  <div class="sidebar-backdrop" data-sidebar-close hidden></div>
  <div id="toasts" class="toast-stack" aria-live="polite" aria-relevant="additions"></div>`;
}

function page({ file, title, pageName, main, script }) {
  const html = `${head(title)}
<body data-page="${pageName}">
  <a class="skip-link" href="#main">Skip to content</a>
  <div class="app-shell">
    ${memberNav()}
    <div class="app-main">
      ${topbar()}
      <main id="main" class="page">
        ${main}
      </main>
    </div>
  </div>
  ${bottom()}
  <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
  <script src="assets/js/data.js"></script>
  <script src="assets/js/store.js"></script>
  <script src="assets/js/ui.js"></script>
  <script src="assets/js/${script}"></script>
</body>
</html>`;
  fs.writeFileSync(path.join(root, file), html);
}

page({
  file: "dashboard.html",
  title: "Home — Aurelia",
  pageName: "dashboard",
  script: "dashboard.js",
  main: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Home</p>
            <h1 id="hello">Welcome</h1>
            <p class="muted" id="hello-sub"></p>
          </div>
          <a class="btn btn-coral" href="discover.html">Discover</a>
        </div>
        <div id="dash-top" class="widget-grid"></div>
        <div id="dash-stats" class="stat-grid four my-3"></div>
        <div id="dash-rec"></div>
        <div id="dash-split" class="split mt-3"></div>
        <div id="availability" class="split mt-3"></div>`
});

page({
  file: "discover.html",
  title: "Discover — Aurelia",
  pageName: "discover",
  script: "discover.js",
  main: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Discover</p>
            <h1>People you may like</h1>
            <p class="muted" id="result-count"></p>
          </div>
          <div class="d-flex gap-2 flex-wrap">
            <button class="btn btn-ghost filter-mobile" type="button" id="open-filters">Filters</button>
            <button class="btn btn-plum" type="button" data-view="card">Card</button>
            <button class="btn btn-ghost" type="button" data-view="grid">Grid</button>
          </div>
        </div>
        <p class="help">Arrow keys in card view: left pass, right like, up save. Photos use a public mask mockup.</p>
        <div class="discover-layout">
          <aside class="surface pad filter-desktop" id="filters">
            <div class="d-flex justify-content-between"><h2 class="h5">Filters</h2><button class="btn btn-ghost filter-mobile" type="button" id="close-filters">Close</button></div>
            <label class="form-label" for="f-q">Search</label>
            <input class="form-control mb-2" id="f-q" type="search" placeholder="Name, city, interest">
            <label class="form-label" for="f-gender">Gender</label>
            <select class="form-select mb-2" id="f-gender"><option value="">Everyone</option><option>Woman</option><option>Man</option></select>
            <label class="form-label">Age <span id="age-readout">21–40</span></label>
            <input type="range" id="f-min" min="18" max="70" value="21">
            <input type="range" id="f-max" min="18" max="70" value="40" aria-label="Maximum age">
            <label class="form-label mt-2" for="f-distance">Distance <span id="dist-readout">80 km</span></label>
            <input type="range" id="f-distance" min="5" max="200" value="80">
            <label class="form-label mt-2" for="f-language">Language</label>
            <select class="form-select mb-2" id="f-language"></select>
            <label class="form-label" for="f-connection">Connection</label>
            <select class="form-select mb-2" id="f-connection"><option value="">Any</option><option>Dating</option><option>Friendship</option><option>Meaningful relationship</option><option>Open to connections</option></select>
            <label class="choice-card"><input type="checkbox" id="f-verified"><span>Verified profiles only</span></label>
          </aside>
          <div id="discover-stage"></div>
        </div>
        <div class="modal fade" id="match-modal" tabindex="-1" aria-labelledby="match-title">
          <div class="modal-dialog modal-dialog-centered"><div class="modal-content"><div class="modal-body text-center p-4">
            <p class="eyebrow">Simulated match</p>
            <h2 id="match-title">It's a match</h2>
            <p>This match exists only in your browser.</p>
            <a class="btn btn-coral" id="match-chat" href="chat.html">Send a message</a>
            <button class="btn btn-ghost" type="button" data-bs-dismiss="modal">Keep discovering</button>
          </div></div></div>
        </div>`
});

page({
  file: "profile.html",
  title: "Profile — Aurelia",
  pageName: "profile",
  script: "profile.js",
  main: `<div id="profile-root"></div>`
});

page({
  file: "chat.html",
  title: "Messages — Aurelia",
  pageName: "chat",
  script: "chat.js",
  main: `
        <div class="page-head"><div><p class="eyebrow">Messages</p><h1>Conversations</h1></div></div>
        <section class="surface chat-layout" id="chat-layout">
          <div class="chat-list">
            <div class="p-2"><label class="visually-hidden" for="chat-search">Search conversations</label><input class="form-control" id="chat-search" type="search" placeholder="Search conversations"></div>
            <div class="chat-scroll" id="chat-people"></div>
          </div>
          <div class="chat-thread" id="thread"></div>
        </section>`
});

page({
  file: "calls.html",
  title: "Calls — Aurelia",
  pageName: "calls",
  script: "calls.js",
  main: `
        <div class="page-head"><div><p class="eyebrow">Calls</p><h1>Call preview</h1><p class="muted">No real call is placed. Switch screens to review each state.</p></div></div>
        <div class="call-switch" id="call-switch">
          <button class="btn btn-ghost" type="button" data-state="outgoing" data-kind="voice">Outgoing</button>
          <button class="btn btn-ghost" type="button" data-state="incoming" data-kind="video">Incoming</button>
          <button class="btn btn-ghost" type="button" data-state="voice" data-kind="voice">Voice</button>
          <button class="btn btn-ghost" type="button" data-state="video" data-kind="video">Video</button>
          <button class="btn btn-ghost" type="button" data-state="missed" data-kind="voice">Missed</button>
          <button class="btn btn-ghost" type="button" data-state="ended" data-kind="video">Ended</button>
        </div>
        <div id="call-root"></div>`
});

page({
  file: "earnings.html",
  title: "Earnings — Aurelia",
  pageName: "earnings",
  script: "earnings.js",
  main: `
        <div class="page-head"><div><p class="eyebrow">Demo ledger</p><h1>Earnings</h1></div></div>
        <div id="earn-root"></div>`
});

page({
  file: "notifications.html",
  title: "Notifications — Aurelia",
  pageName: "notifications",
  script: "notifications.js",
  main: `
        <div class="page-head">
          <div><p class="eyebrow">Alerts</p><h1>Notifications</h1></div>
          <button class="btn btn-ghost" type="button" id="mark-all">Mark all read</button>
        </div>
        <div class="d-flex gap-2 flex-wrap mb-3" id="note-filters">
          <button class="btn btn-plum" type="button" data-filter="all">All</button>
          <button class="btn btn-ghost" type="button" data-filter="like">Likes</button>
          <button class="btn btn-ghost" type="button" data-filter="match">Matches</button>
          <button class="btn btn-ghost" type="button" data-filter="message">Messages</button>
          <button class="btn btn-ghost" type="button" data-filter="verification">Verification</button>
          <button class="btn btn-ghost" type="button" data-filter="call">Calls</button>
          <button class="btn btn-ghost" type="button" data-filter="payout">Payouts</button>
        </div>
        <div id="note-list"></div>`
});

const settingsMain = `
<div class="page-head"><div><p class="eyebrow">Settings</p><h1>Privacy and account</h1></div></div>
<div class="settings-layout">
  <nav class="surface pad settings-nav" id="settings-nav" aria-label="Settings sections">
    ${[
      ["profile", "Edit profile"],
      ["account", "Account"],
      ["contact", "Email and phone"],
      ["photos", "Photo privacy"],
      ["discovery", "Discovery"],
      ["location", "Location"],
      ["chat", "Chat permissions"],
      ["calls", "Voice and video"],
      ["blocked", "Blocked profiles"],
      ["notifications", "Notifications"],
      ["theme", "Theme"],
      ["security", "Password"],
      ["deactivate", "Deactivate"],
      ["delete", "Delete"],
      ["earning", "Earning demo"]
    ].map(([id, label]) => `<button class="side-nav" type="button" data-panel-link="${id}" style="display:block;width:100%;text-align:left;background:transparent;border:0;padding:.55rem .2rem;font-weight:700">${label}</button>`).join("")}
  </nav>
  <div>
    <section class="surface pad" data-panel="profile">
      <h2>Edit profile</h2>
      <label class="form-label" for="s-name">Display name</label>
      <input class="form-control mb-2" id="s-name" maxlength="24">
      <div class="row g-2">
        <div class="col-md-6"><label class="form-label" for="s-city">City</label><input class="form-control" id="s-city"></div>
        <div class="col-md-6"><label class="form-label" for="s-country">Country</label><input class="form-control" id="s-country"></div>
      </div>
      <label class="form-label mt-2" for="s-education">Education</label>
      <select class="form-select" id="s-education"><option>High school</option><option>Bachelor's</option><option>Master's</option><option>Doctorate</option><option>Trade / vocational</option><option>Prefer not to say</option></select>
      <label class="form-label mt-2" for="s-occupation">Occupation</label>
      <select class="form-select" id="s-occupation"><option>Student</option><option>Working professional</option><option>Business owner</option><option>Freelancer</option><option>Other</option></select>
      <div id="marital-field" hidden>
        <label class="form-label mt-2" for="s-marital">Marital status</label>
        <select class="form-select" id="s-marital"><option value="">Select</option><option>Single</option><option>Married</option><option>Divorced</option><option>Widowed</option><option>Separated</option></select>
      </div>
      <label class="form-label mt-2" for="s-bio">Bio</label>
      <textarea class="form-control" id="s-bio" maxlength="400"></textarea>
      <span class="form-label">Interests</span>
      <div class="chip-grid" id="s-interests"></div>
      <button class="btn btn-coral mt-3" type="button" id="save-profile">Save profile</button>
    </section>
    <section class="surface pad" data-panel="account" hidden>
      <h2>Account information</h2>
      <label class="form-label" for="s-email">Email</label>
      <input class="form-control" id="s-email" readonly>
      <label class="form-label mt-2" for="s-phone">Phone</label>
      <input class="form-control" id="s-phone" readonly>
      <p class="help">These values are shown to you only. Public profiles do not include them.</p>
    </section>
    <section class="surface pad" data-panel="contact" hidden>
      <h2>Email and phone display</h2>
      <label class="choice-card"><input type="checkbox" id="show-verified" checked><span>Show verification badge when the demo status is verified</span></label>
      <label class="choice-card mt-2"><input type="checkbox" checked disabled><span>Email stays hidden on public profiles</span></label>
      <label class="choice-card mt-2"><input type="checkbox" checked disabled><span>Phone number stays hidden on public profiles</span></label>
      <label class="choice-card mt-2"><input type="checkbox" id="show-city" checked><span>Allow city to appear when location privacy is set to city</span></label>
      <button class="btn btn-coral mt-3" type="button" data-save-privacy>Save display preferences</button>
    </section>
    <section class="surface pad" data-panel="photos" hidden>
      <h2>Photo privacy</h2>
      <p>Your public profile displays the masked preview. Original photos are private and are not shown publicly. The slider changes the mockup only.</p>
      <label class="choice-card"><input type="checkbox" id="mask-public" checked><span>Use masked public previews</span></label>
      <label class="form-label mt-3" for="mask-strength">Mask strength <span id="mask-strength-label">72</span></label>
      <input type="range" id="mask-strength" min="20" max="100" value="72">
      <button class="btn btn-coral mt-3" type="button" data-save-privacy>Save photo privacy</button>
    </section>
    <section class="surface pad" data-panel="discovery" hidden>
      <h2>Discovery visibility</h2>
      <label class="form-label" for="discovery">Who can discover you</label>
      <select class="form-select" id="discovery"><option value="visible">Visible in discovery</option><option value="paused">Paused</option></select>
      <button class="btn btn-coral mt-3" type="button" data-save-privacy>Save discovery</button>
    </section>
    <section class="surface pad" data-panel="location" hidden>
      <h2>Location privacy</h2>
      <label class="form-label" for="location-privacy">Public location</label>
      <select class="form-select" id="location-privacy"><option value="city">City and country</option><option value="country">Country only</option><option value="hidden">Hidden</option></select>
      <p class="help">Street addresses are never part of this design.</p>
      <button class="btn btn-coral mt-3" type="button" data-save-privacy>Save location privacy</button>
    </section>
    <section class="surface pad" data-panel="chat" hidden>
      <h2>Chat permissions</h2>
      <label class="form-label" for="chat-perm">Who can message you</label>
      <select class="form-select" id="chat-perm"><option value="everyone">Everyone</option><option value="matches">Matches only</option><option value="nobody">Nobody</option></select>
      <button class="btn btn-coral mt-3" type="button" data-save-privacy>Save chat permissions</button>
    </section>
    <section class="surface pad" data-panel="calls" hidden>
      <h2>Voice and video availability</h2>
      <label class="choice-card"><input type="checkbox" id="set-voice"><span>Available for voice calls</span></label>
      <label class="choice-card mt-2"><input type="checkbox" id="set-video"><span>Available for video calls</span></label>
      <button class="btn btn-coral mt-3" type="button" data-save-privacy>Save availability</button>
    </section>
    <section class="surface pad" data-panel="blocked" hidden>
      <h2>Blocked profiles</h2>
      <div id="blocked-list"></div>
    </section>
    <section class="surface pad" data-panel="notifications" hidden>
      <h2>Notification preferences</h2>
      ${["likes", "matches", "messages", "verification", "calls", "payouts"].map((id) => `<label class="choice-card mb-2"><input type="checkbox" data-note="${id}" checked><span>${id[0].toUpperCase() + id.slice(1)}</span></label>`).join("")}
      <button class="btn btn-coral mt-2" type="button" id="save-notes">Save notifications</button>
    </section>
    <section class="surface pad" data-panel="theme" hidden>
      <h2>Theme</h2>
      <div class="d-flex gap-2 flex-wrap">
        <button class="btn btn-ghost" type="button" data-theme-choice="light" aria-pressed="false">Light</button>
        <button class="btn btn-ghost" type="button" data-theme-choice="dark" aria-pressed="false">Dark</button>
        <button class="btn btn-ghost" type="button" data-theme-choice="system" aria-pressed="false">System</button>
      </div>
      <p class="help mt-2">Light is the default. The choice is saved in this browser.</p>
    </section>
    <section class="surface pad" data-panel="security" hidden>
      <h2>Password and security</h2>
      <p class="demo-note">This form checks that the fields match. It does not set a real password.</p>
      <label class="form-label" for="pass-current">Current password</label>
      <input class="form-control" id="pass-current" type="password" autocomplete="current-password">
      <label class="form-label mt-2" for="pass-new">New password</label>
      <input class="form-control" id="pass-new" type="password" autocomplete="new-password">
      <label class="form-label mt-2" for="pass-confirm">Confirm new password</label>
      <input class="form-control" id="pass-confirm" type="password" autocomplete="new-password">
      <p class="field-error" id="pass-error"></p>
      <button class="btn btn-coral mt-2" type="button" id="save-password">Update password</button>
    </section>
    <section class="surface pad" data-panel="deactivate" hidden>
      <h2>Deactivate account</h2>
      <p>Deactivation pauses discovery in this demo and shows a banner. You can come back.</p>
      <button class="btn btn-danger-soft" type="button" id="deactivate">Deactivate demo account</button>
      <button class="btn btn-ghost" type="button" id="reactivate">Reactivate</button>
    </section>
    <section class="surface pad" data-panel="delete" hidden>
      <h2>Delete account</h2>
      <p>Type DELETE to confirm. This removes the local demo profile and does not delete a real account.</p>
      <label class="form-label" for="delete-confirm">Confirmation</label>
      <input class="form-control" id="delete-confirm" placeholder="DELETE">
      <button class="btn btn-danger-soft mt-3" type="button" id="delete-account">Delete demo account</button>
    </section>
    <section class="surface pad" data-panel="earning" hidden>
      <h2>Earning program</h2>
      <p id="earn-women-copy" hidden>This optional demo program is available because this profile is a woman. Amounts stay fictional.</p>
      <p id="earn-men-copy" hidden>The earning program is available only for women. It is not shown for a man.</p>
      <label class="choice-card mt-2" id="earn-join-wrap"><input type="checkbox" id="earn-toggle"><span>Join the earning program</span></label>
      <button class="btn btn-coral mt-3" type="button" id="save-earning">Save enrollment</button>
    </section>
  </div>
</div>`;

page({
  file: "settings.html",
  title: "Settings — Aurelia",
  pageName: "settings",
  script: "settings.js",
  main: settingsMain
});

const adminHtml = `${head("Admin — Aurelia")}
<body data-page="admin">
  <a class="skip-link" href="#main">Skip to content</a>
  <div class="app-shell">
    <aside class="app-sidebar" id="sidebar">
      <a class="brand" href="admin.html"><span class="brand-mark">A</span><span class="brand-name">Admin</span></a>
      <nav class="side-nav" id="admin-nav" aria-label="Admin">
        <a href="#overview" data-admin-link="overview">Overview</a>
        <a href="#users" data-admin-link="users">Members</a>
        <a href="#verification" data-admin-link="verification">Verification queue</a>
        <a href="#moderation" data-admin-link="moderation">Profile moderation</a>
        <a href="#reports" data-admin-link="reports">Reported accounts</a>
        <a href="#activity" data-admin-link="activity">Activity</a>
        <a href="#earning" data-admin-link="earning">Earning enrollment</a>
        <a href="#payouts" data-admin-link="payouts">Payout requests</a>
      </nav>
      <div class="side-foot">
        <a href="dashboard.html">Back to app</a>
        <button type="button" data-reset>Reset demo</button>
      </div>
    </aside>
    <div class="app-main">
      <header class="topbar">
        <button type="button" class="icon-btn sidebar-toggle" data-sidebar-open aria-label="Open menu"><i class="bi bi-list"></i></button>
        <form class="top-search" role="search" onsubmit="return false">
          <label class="visually-hidden" for="admin-search">Search members</label>
          <i class="bi bi-search"></i>
          <input id="admin-search" type="search" placeholder="Search demo members">
        </form>
        <div class="top-actions">
          <button class="icon-btn" type="button" data-theme-toggle aria-label="Switch color theme"><i class="bi bi-moon-stars"></i></button>
          <a class="btn btn-ghost" href="dashboard.html">App</a>
        </div>
      </header>
      <main id="main" class="page">
        <div class="demo-note mb-3">Admin actions update fictional records in this browser only. They do not change real accounts or payouts.</div>
        <div class="admin-metrics mb-3">
          <article class="surface pad"><div class="help">Members</div><strong id="metric-members">0</strong></article>
          <article class="surface pad"><div class="help">Verified</div><strong id="metric-verified">0</strong></article>
          <article class="surface pad"><div class="help">Open reports</div><strong id="metric-reports">0</strong></article>
          <article class="surface pad"><div class="help">Pending payouts</div><strong id="metric-payouts">0</strong></article>
        </div>
        <section data-admin-panel="overview">
          <h1>Overview</h1>
          <p>A snapshot of the fictional community used to review moderation, verification, and the earning ledger.</p>
          <div id="activity"></div>
        </section>
        <section data-admin-panel="users" hidden>
          <div class="d-flex justify-content-between flex-wrap gap-2"><h1>Members</h1>
            <label class="visually-hidden" for="admin-status">Status filter</label>
            <select id="admin-status" class="form-select" style="max-width:240px"><option value="all">All statuses</option><option>Active</option><option>Suspended</option><option>Pending review</option><option>Verified</option><option>Action required</option></select>
          </div>
          <div id="user-table"></div>
        </section>
        <section data-admin-panel="verification" hidden>
          <h1>Verification queue</h1>
          <div id="verify-queue"></div>
        </section>
        <section data-admin-panel="moderation" hidden>
          <h1>Profile moderation</h1>
          <div id="moderation-list"></div>
        </section>
        <section data-admin-panel="reports" hidden>
          <h1>Reported accounts</h1>
          <div id="report-list"></div>
        </section>
        <section data-admin-panel="activity" hidden>
          <h1>Chat and call activity</h1>
          <div id="activity-panel"></div>
        </section>
        <section data-admin-panel="earning" hidden>
          <h1>Earning-program enrollment</h1>
          <p class="help">In this demo, earning enrollment is listed for women members.</p>
          <div id="earn-list"></div>
        </section>
        <section data-admin-panel="payouts" hidden>
          <h1>Payout requests</h1>
          <div id="payout-table"></div>
        </section>
      </main>
    </div>
  </div>
  <div class="sidebar-backdrop" data-sidebar-close hidden></div>
  <div class="modal fade" id="user-modal" tabindex="-1"><div class="modal-dialog modal-dialog-centered modal-lg"><div class="modal-content"><div class="modal-header"><h2 class="modal-title fs-5">Member</h2><button class="btn-close" type="button" data-bs-dismiss="modal" aria-label="Close"></button></div><div class="modal-body" id="drawer-body"></div></div></div></div>
  <div id="toasts" class="toast-stack" aria-live="polite"></div>
  <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
  <script src="assets/js/data.js"></script>
  <script src="assets/js/store.js"></script>
  <script src="assets/js/ui.js"></script>
  <script src="assets/js/admin.js"></script>
</body>
</html>`;

fs.writeFileSync(path.join(root, "admin.html"), adminHtml);
console.log("pages written");
