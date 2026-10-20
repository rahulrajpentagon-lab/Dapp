# Aurelia

Premium dating and social-connection **frontend theme**. It is a static HTML, CSS, and JavaScript demo with fictional members. There is no backend, database, authentication service, or payment integration.

Aurelia is for adults 18+. Email codes, selfie checks, matches, messages, earnings, and payouts are simulated in the browser. They are not real services.

## Run it

The files live in the XAMPP web root, so Apache can serve them directly.

1. Start Apache from the XAMPP control panel.
2. Open [http://localhost/Dapp/](http://localhost/Dapp/).

Or, from this folder, with PHP on the path:

```bash
php -S localhost:8080
```

Then open [http://localhost:8080/](http://localhost:8080/).

No build step and no package install. Pages load Bootstrap 5, Bootstrap Icons, and Google Fonts from a CDN, and portrait photos from Unsplash. An internet connection is required for those assets. If a photo fails, the theme falls back to `assets/img/placeholder.svg`.

## Brand

- Deep plum and coral on a soft lavender background
- Fraunces for headings, Manrope for interface text
- Light theme by default, with a dark theme and a system option in Settings
- Theme choice, profile, messages, and admin edits are stored in `localStorage` under `aurelia_demo_v1`

Use **Reset demo** in the sidebar or site footer to clear that data.

## Demo login

1. Open **Log in**.
2. Enter any valid email.
3. Use the code **482913**.

No email is sent. Registration has the same demo code. Gender choices are Woman and Man. The optional earning step appears only when Woman is selected.

The home dashboard opens with a sample member, Alex Rivera, so the interface can be reviewed before registration. Completing the wizard replaces that sample.

## File structure

```
index.html              Landing page
login.html              Email and demo OTP
register.html           Eight-step profile wizard
dashboard.html          Logged-in home
discover.html           Card and grid discovery
profile.html            Public profile preview
chat.html               Demo conversations
calls.html              Call-screen previews
earnings.html           Fictional earning ledger
notifications.html      Alerts
settings.html           Privacy, theme, account
admin.html              Moderation theme
privacy.html            Sample privacy copy
terms.html              Sample terms
safety.html             Safety notes
contact.html            Contact form (not delivered)
assets/css/aurelia.css  Design system and layouts
assets/js/data.js       Fictional members, messages, admin records
assets/js/store.js      localStorage state
assets/js/ui.js         Theme, toasts, confirmations, shell behavior
assets/js/*.js          Page interactions
assets/img/placeholder.svg
assets/favicon.svg
```

`tools/build-pages.js` regenerates the signed-in and admin HTML shells. Re-run it with `node tools/build-pages.js` only if you change that generator. Page behavior lives in the JavaScript files, not in the generator.

## Reusable interface

Shared patterns in `aurelia.css` include plum, coral, ghost, and soft buttons; form controls; choice cards and chips; profile cards; avatars; verification and status badges; progress bars; toasts; empty states; skeletons; pagination; tables; upload cards; the step wizard; chat bubbles; and earnings summary cards. Bootstrap modals, dropdowns, and the accordion supply overlays and the FAQ.

## Screens that need a backend later

These screens are visual and interactive only. A future Laravel API would need to replace the browser simulation for:

- Email and phone verification codes
- Account registration, sessions, password storage, deactivation, and deletion
- Profile, preference, and settings persistence
- Photo storage, real masking or moderation, and original-photo access control
- Selfie identity verification and review queues
- Discovery ranking, search, filters, likes, passes, and matches
- Real-time chat, attachments, read receipts, and typing
- Voice and video calls (WebRTC or a call provider), plus any recording policy that can actually be enforced server-side
- Push or email notifications
- Block and report intake for human moderators
- Earning enrollment, KYC, balances, and payouts through a real payment provider
- Admin actions on users, verification, moderation, reports, and payouts

Public marketing pages (`index.html` and the legal pages) are the only screens written as indexable landing content. App and admin screens send `noindex`.

Open Graph tags on the landing page use `https://example.com/` placeholders and should be replaced before a public launch.
