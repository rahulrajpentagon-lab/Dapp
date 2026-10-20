window.AureliaStore = (function () {
  const KEY = "aurelia_demo_v1";
  const D = () => window.AureliaData;

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function seed() {
    const data = D();
    return {
      theme: "light",
      session: {
        email: data.sampleProfile.email,
        guest: false,
        sample: true
      },
      profile: clone(data.sampleProfile),
      likes: ["p3"],
      passes: [],
      saved: ["p5"],
      blocks: [],
      notifications: clone(data.notifications),
      conversations: clone(data.conversations),
      transactions: clone(data.transactions),
      payouts: clone(data.payouts),
      earnings: clone(data.earnings),
      adminUsers: clone(data.adminUsers),
      reports: clone(data.reports),
      moderation: clone(data.moderation),
      settings: {
        showVerified: true,
        hideEmail: true,
        hidePhone: true,
        showCity: true,
        discovery: "visible",
        location: "city",
        chatPerm: "matches",
        voice: true,
        video: false,
        notifications: {
          likes: true,
          matches: true,
          messages: true,
          verification: true,
          calls: true,
          payouts: true
        },
        maskPublic: true,
        maskStrength: 72,
        deactivated: false
      },
      rates: {
        currency: "INR",
        unit: "month",
        chat: 10000,
        voice: 20000,
        video: 50000
      },
      bannerHidden: false
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return seed();
      const parsed = JSON.parse(raw);
      if (parsed.profile && parsed.profile.gender !== "Woman") {
        parsed.profile.eligibleDemo = false;
        parsed.profile.earningJoined = false;
      }
      const base = seed();
      return Object.assign(base, parsed, {
        settings: Object.assign(base.settings, parsed.settings || {}),
        rates: Object.assign(base.rates, parsed.rates || {}),
        earnings: Object.assign(base.earnings, parsed.earnings || {}),
        session: Object.assign(base.session, parsed.session || {})
      });
    } catch (err) {
      return seed();
    }
  }

  let state = load();

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      return false;
    }
  }

  function get() {
    return state;
  }

  function update(mutator) {
    mutator(state);
    save();
    return state;
  }

  function reset() {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem("aurelia_draft");
    sessionStorage.removeItem("aurelia_banner_hidden");
    state = seed();
    save();
    return state;
  }

  function profile() {
    if (state.profile) return state.profile;
    if (state.session && state.session.sample) return D().sampleProfile;
    return {
      displayName: "Guest",
      photos: [],
      city: "",
      country: "",
      languages: [],
      interests: [],
      bio: "",
      earningJoined: false,
      selfieStatus: "Not started",
      occupation: "",
      maritalStatus: "",
      education: "",
      connectionType: "",
      chat: false,
      voice: false,
      video: false
    };
  }

  function enrolled() {
    const profile = state.profile;
    return !!(profile && profile.gender === "Woman" && profile.earningJoined);
  }

  function findProfile(id) {
    return D().profiles.find((p) => p.id === id) || null;
  }

  function currency() {
    const code = state.rates.currency || "INR";
    return D().currencies[code] || D().currencies.INR;
  }

  function money(amount) {
    const n = Number(amount) || 0;
    const abs = Math.abs(Math.round(n)).toLocaleString("en-IN");
    return (n < 0 ? "−" : "") + currency().symbol + abs;
  }

  function potential(key) {
    const amount = state.rates[key] || 0;
    const unit = state.rates.unit || "month";
    return "Illustrative potential: up to " + money(amount) + " / " + unit;
  }

  save();

  return { get, update, reset, save, profile, enrolled, findProfile, currency, money, potential, seed };
})();
