window.AureliaData = (function () {
  const img = (id, w) =>
    "https://images.unsplash.com/" + id + "?auto=format&fit=crop&w=" + (w || 900) + "&q=75";

  const places = {
    India: ["Mumbai", "Bengaluru", "Delhi", "Kochi", "Jaipur"],
    Portugal: ["Lisbon", "Porto"],
    Canada: ["Toronto", "Montreal", "Vancouver"],
    Singapore: ["Singapore"],
    "United Kingdom": ["London", "Manchester", "Edinburgh"],
    Japan: ["Kyoto", "Tokyo", "Osaka"],
    Mexico: ["Mexico City", "Guadalajara"],
    Spain: ["Barcelona", "Madrid", "Valencia"],
    France: ["Lyon", "Paris", "Bordeaux"],
    "United Arab Emirates": ["Dubai", "Abu Dhabi"],
    Germany: ["Berlin", "Hamburg", "Munich"],
    "United States": ["Austin", "New York", "Seattle"]
  };

  const languages = ["English", "Hindi", "Spanish", "French", "Arabic", "Mandarin", "Japanese", "Portuguese", "German", "Korean", "Tamil", "Bengali"];
  const interests = ["Travel", "Cooking", "Music", "Fitness", "Reading", "Art", "Movies", "Hiking", "Photography", "Yoga", "Coffee", "Gaming", "Dance", "Volunteering", "Design", "Pets", "Fashion", "Food"];
  const currencies = {
    INR: { symbol: "₹", label: "Indian Rupee" },
    USD: { symbol: "$", label: "US Dollar" },
    EUR: { symbol: "€", label: "Euro" },
    GBP: { symbol: "£", label: "British Pound" }
  };

  const profiles = [
    {
      id: "p1",
      name: "Amelia Hart",
      age: 29,
      gender: "Woman",
      city: "Lisbon",
      country: "Portugal",
      languages: ["English", "Portuguese", "French"],
      education: "Master's",
      occupation: "Working professional",
      maritalStatus: "Single",
      job: "Product designer",
      bio: "I design calm digital products and spend weekends hunting for the best pastel de nata. Looking for someone curious, kind, and happy to wander a new neighborhood.",
      interests: ["Design", "Travel", "Coffee", "Photography", "Art"],
      verified: true,
      online: true,
      likesYou: true,
      compatibility: 94,
      why: "You both prefer thoughtful conversation, share design and travel interests, and are open to a meaningful relationship.",
      connection: "Meaningful relationship",
      distance: "6 km away",
      lastActive: "Online now",
      photos: [img("photo-1494790108377-be9c29b29330"), img("photo-1524504388940-b1c1722653e1"), img("photo-1488426862026-3ee34a7d66df")]
    },
    {
      id: "p2",
      name: "Noah Bennett",
      age: 32,
      gender: "Man",
      city: "Toronto",
      country: "Canada",
      languages: ["English", "French"],
      education: "Master's",
      occupation: "Working professional",
      job: "Architect",
      bio: "I sketch buildings for a living and cook when I need to think. I like long walks, live music, and people who ask good questions.",
      interests: ["Art", "Cooking", "Music", "Hiking", "Coffee"],
      verified: true,
      online: false,
      likesYou: false,
      compatibility: 88,
      why: "Shared creative work, a similar age range, and overlapping interests in art, food, and music.",
      connection: "Dating",
      distance: "18 km away",
      lastActive: "Active today",
      photos: [img("photo-1500648767791-00dcc994a43e"), img("photo-1506794778202-cad84cf45f1d"), img("photo-1492562080023-ab3db95bfbce")]
    },
    {
      id: "p3",
      name: "Sofia Rahman",
      age: 27,
      gender: "Woman",
      city: "Singapore",
      country: "Singapore",
      languages: ["English", "Bengali", "Mandarin"],
      education: "Doctorate",
      occupation: "Working professional",
      maritalStatus: "Single",
      job: "Research scientist",
      bio: "Lab days, night markets, and a soft spot for science fiction. I want a friendship that can grow into something steady.",
      interests: ["Reading", "Food", "Travel", "Movies", "Volunteering"],
      verified: true,
      online: true,
      likesYou: true,
      compatibility: 91,
      why: "You overlap on reading, food, and a preference for something steady rather than rushed.",
      connection: "Friendship",
      distance: "2 km away",
      lastActive: "Online now",
      photos: [img("photo-1534528741775-53994a69daeb"), img("photo-1529626455594-4ff0802cfb7e"), img("photo-1544005313-94ddf0286df2")]
    },
    {
      id: "p4",
      name: "Julian Okoye",
      age: 31,
      gender: "Man",
      city: "London",
      country: "United Kingdom",
      languages: ["English"],
      education: "Bachelor's",
      occupation: "Freelancer",
      job: "Session musician",
      bio: "Guitar, late trains, and Sunday roasts. I am looking for easy conversation and someone who will split a concert ticket.",
      interests: ["Music", "Cooking", "Movies", "Travel", "Coffee"],
      verified: true,
      online: true,
      likesYou: false,
      compatibility: 86,
      why: "Music and food are high on both lists, and you are both open to dating at a comfortable pace.",
      connection: "Dating",
      distance: "11 km away",
      lastActive: "Online now",
      photos: [img("photo-1507003211169-0a1dd7228f2d"), img("photo-1539571696357-5a69c17a67c6"), img("photo-1504257432389-52343af06ae3")]
    },
    {
      id: "p5",
      name: "Hana Sato",
      age: 26,
      gender: "Woman",
      city: "Kyoto",
      country: "Japan",
      languages: ["Japanese", "English"],
      education: "Bachelor's",
      occupation: "Business owner",
      maritalStatus: "Single",
      job: "Ceramicist",
      bio: "I run a small studio and like quiet mornings. Hoping to meet someone gentle, curious, and glad to try new cafes.",
      interests: ["Art", "Coffee", "Travel", "Photography", "Yoga"],
      verified: false,
      online: false,
      likesYou: false,
      compatibility: 84,
      why: "A shared interest in art and calm, in-person time rather than constant messaging.",
      connection: "Meaningful relationship",
      distance: "40 km away",
      lastActive: "Active yesterday",
      photos: [img("photo-1524502397800-2eeaad7c3fe5"), img("photo-1517841905240-472988babdf9"), img("photo-1479936343636-73cdc5aae0c3")]
    },
    {
      id: "p6",
      name: "Mateo Alvarez",
      age: 34,
      gender: "Man",
      city: "Mexico City",
      country: "Mexico",
      languages: ["Spanish", "English"],
      education: "Bachelor's",
      occupation: "Business owner",
      job: "Restaurant owner",
      bio: "I feed people for a living. When I am off the line I want long lunches, galleries, and someone who laughs easily.",
      interests: ["Cooking", "Food", "Art", "Travel", "Music"],
      verified: true,
      online: false,
      likesYou: true,
      compatibility: 82,
      why: "Food, travel, and a similar hope for something warm and consistent.",
      connection: "Open to connections",
      distance: "25 km away",
      lastActive: "Active 3 hours ago",
      photos: [img("photo-1488161628813-04466f872be2"), img("photo-1463453091185-61582044d556"), img("photo-1492562080023-ab3db95bfbce")]
    },
    {
      id: "p7",
      name: "Priya Nair",
      age: 28,
      gender: "Woman",
      city: "Bengaluru",
      country: "India",
      languages: ["English", "Hindi", "Tamil"],
      education: "Master's",
      occupation: "Working professional",
      maritalStatus: "Single",
      job: "Software engineer",
      bio: "I build developer tools and unwind with dance class and filter coffee. Looking for kindness first, chemistry second.",
      interests: ["Dance", "Coffee", "Travel", "Fitness", "Movies"],
      verified: true,
      online: true,
      likesYou: false,
      compatibility: 90,
      why: "Close in age, shared languages, and a mutual interest in an intentional connection.",
      connection: "Meaningful relationship",
      distance: "4 km away",
      lastActive: "Online now",
      photos: [img("photo-1531746020798-e6953c6e8e04"), img("photo-1520813792240-56fc4a3765a7"), img("photo-1502823403499-6ccfcf4fb453")]
    },
    {
      id: "p8",
      name: "Elias Marin",
      age: 30,
      gender: "Man",
      city: "Barcelona",
      country: "Spain",
      languages: ["Spanish", "English", "French"],
      education: "Master's",
      occupation: "Freelancer",
      job: "Writer",
      bio: "Essays, sea swims, and bookshops that stay open late. I would like a friend who might become something more.",
      interests: ["Reading", "Travel", "Yoga", "Art", "Coffee"],
      verified: true,
      online: true,
      likesYou: true,
      compatibility: 93,
      why: "You both listed reading, travel, and an openness to friendship as well as dating.",
      connection: "Friendship",
      distance: "9 km away",
      lastActive: "Online now",
      photos: [img("photo-1521119989659-a83eee488004"), img("photo-1531384441138-2736e62e0919"), img("photo-1500648767791-00dcc994a43e")]
    },
    {
      id: "p9",
      name: "Chloe Dubois",
      age: 33,
      gender: "Woman",
      city: "Lyon",
      country: "France",
      languages: ["French", "English"],
      education: "Doctorate",
      occupation: "Working professional",
      maritalStatus: "Divorced",
      job: "Physician",
      bio: "Hospital weeks are full, so my off days are for markets and slow dinners. I value honesty and a good sense of humor.",
      interests: ["Cooking", "Hiking", "Travel", "Reading", "Pets"],
      verified: true,
      online: false,
      likesYou: false,
      compatibility: 80,
      why: "Similar education preferences and a shared wish for unhurried time together.",
      connection: "Dating",
      distance: "30 km away",
      lastActive: "Active yesterday",
      photos: [img("photo-1544005313-94ddf0286df2"), img("photo-1494790108377-be9c29b29330"), img("photo-1517841905240-472988babdf9")]
    },
    {
      id: "p10",
      name: "Omar Farouk",
      age: 36,
      gender: "Man",
      city: "Dubai",
      country: "United Arab Emirates",
      languages: ["Arabic", "English"],
      education: "Bachelor's",
      occupation: "Freelancer",
      job: "Photographer",
      bio: "I chase good light and better conversations. Hoping to meet someone grounded who still likes a spontaneous plan.",
      interests: ["Photography", "Travel", "Fitness", "Coffee", "Design"],
      verified: false,
      online: false,
      likesYou: false,
      compatibility: 77,
      why: "Photography, travel, and a preference for flexible schedules line up.",
      connection: "Open to connections",
      distance: "55 km away",
      lastActive: "Active 2 days ago",
      photos: [img("photo-1506794778202-cad84cf45f1d"), img("photo-1539571696357-5a69c17a67c6"), img("photo-1521119989659-a83eee488004")]
    },
    {
      id: "p11",
      name: "Lena Vogt",
      age: 25,
      gender: "Woman",
      city: "Berlin",
      country: "Germany",
      languages: ["German", "English"],
      education: "Master's",
      occupation: "Student",
      maritalStatus: "Single",
      job: "Graduate student",
      bio: "Studying urban design, cycling everywhere, and always down for a gallery opening. Friendship first is perfect.",
      interests: ["Design", "Art", "Fitness", "Music", "Coffee"],
      verified: true,
      online: true,
      likesYou: false,
      compatibility: 85,
      why: "Design and art overlap, and you both selected friendship as a welcome place to start.",
      connection: "Friendship",
      distance: "7 km away",
      lastActive: "Online now",
      photos: [img("photo-1529626455594-4ff0802cfb7e"), img("photo-1488426862026-3ee34a7d66df"), img("photo-1464863979621-258859e62245")]
    },
    {
      id: "p12",
      name: "Caleb Brooks",
      age: 29,
      gender: "Man",
      city: "Austin",
      country: "United States",
      languages: ["English", "Spanish"],
      education: "Trade / vocational",
      occupation: "Working professional",
      job: "Chef",
      bio: "Breakfast tacos, live sets, and trail mornings. I am dating with intention and I still believe in a great first coffee.",
      interests: ["Cooking", "Music", "Hiking", "Pets", "Food"],
      verified: true,
      online: true,
      likesYou: false,
      compatibility: 83,
      why: "Food and music are common ground, and your connection preferences are compatible.",
      connection: "Dating",
      distance: "14 km away",
      lastActive: "Online now",
      photos: [img("photo-1539571696357-5a69c17a67c6"), img("photo-1500648767791-00dcc994a43e"), img("photo-1488161628813-04466f872be2")]
    }
  ];

  const sampleProfile = {
    source: "sample",
    email: "alex.rivera@example.com",
    phoneCode: "+91",
    phone: "9876543210",
    dob: "1996-04-18",
    gender: "Man",
    genderCustom: "",
    eligibleDemo: false,
    earningJoined: false,
    legalName: "Alex Rivera",
    bankName: "Aurelia Demo Bank",
    accountNumber: "000011112222",
    ifsc: "DEMO0001234",
    displayName: "Alex Rivera",
    country: "India",
    city: "Mumbai",
    languages: ["English", "Hindi"],
    education: "Master's",
    occupation: "Working professional",
    bio: "Brand strategist who likes long dinners, test cricket, and people who mean what they say. This is a sample profile stored only in your browser.",
    interests: ["Travel", "Coffee", "Music", "Cooking", "Design"],
    ageMin: 24,
    ageMax: 36,
    distance: 50,
    prefCountries: ["Anywhere"],
    prefLanguages: ["English", "Hindi"],
    prefEducation: "Any",
    prefOccupations: ["Everyone"],
    connectionType: "Open to connections",
    chat: true,
    voice: true,
    video: false,
    photos: [img("photo-1500648767791-00dcc994a43e", 800), img("photo-1507003211169-0a1dd7228f2d", 800), img("photo-1492562080023-ab3db95bfbce", 800)],
    selfieStatus: "verified",
    selfieImage: "",
    maskOn: true,
    termsAccepted: true
  };

  const conversations = [
    {
      id: "c1",
      profileId: "p4",
      unread: 2,
      messages: [
        { from: "them", text: "That live set in Camden was loud in the best way.", time: "Yesterday 18:12" },
        { from: "me", text: "I am still humming the encore. Coffee this week?", time: "Yesterday 18:20" },
        { from: "them", text: "Thursday after 7 works. There is a quiet place near King's Cross.", time: "09:14" },
        { from: "them", text: "I will send the pin as a neighborhood, not my address.", time: "09:15" }
      ]
    },
    {
      id: "c2",
      profileId: "p7",
      unread: 0,
      messages: [
        { from: "them", text: "Your note about filter coffee made me smile.", time: "Mon 11:02" },
        { from: "me", text: "It is a serious subject. Dance class tonight?", time: "Mon 11:10" },
        { from: "them", text: "Already there. Tell me what you are working on this week.", time: "Mon 11:16" }
      ]
    },
    {
      id: "c3",
      profileId: "p8",
      unread: 1,
      messages: [
        { from: "me", text: "Which bookshop stays open late in your neighborhood?", time: "Tue 20:02" },
        { from: "them", text: "There is one by the marina that still has chairs outside. I can describe the street, not the door number.", time: "Tue 20:40" }
      ]
    }
  ];

  const notifications = [
    { id: "n1", type: "like", title: "New like", body: "Amelia Hart liked your profile.", time: "12 min ago", href: "profile.html?id=p1", read: false },
    { id: "n2", type: "match", title: "New match", body: "You and Sofia Rahman matched. Say hello when you are ready.", time: "1 hour ago", href: "chat.html?with=p3", read: false },
    { id: "n3", type: "message", title: "New message", body: "Julian sent a note about Thursday coffee.", time: "2 hours ago", href: "chat.html?with=p4", read: false },
    { id: "n4", type: "verification", title: "Verification update", body: "Sample selfie status: Verified. This is a demo label, not an identity check.", time: "Yesterday", href: "settings.html#account", read: true },
    { id: "n5", type: "call", title: "Call request", body: "Priya invited you to a voice call. Preview the call screens to respond.", time: "Yesterday", href: "calls.html?state=incoming&kind=voice&with=p7", read: false },
    { id: "n6", type: "payout", title: "Payout status", body: "Demo payout AU-2041 is marked pending. No money has moved.", time: "2 days ago", href: "earnings.html", read: true },
    { id: "n7", type: "like", title: "New like", body: "Mateo Alvarez liked your profile.", time: "3 days ago", href: "profile.html?id=p6", read: true },
    { id: "n8", type: "message", title: "New message", body: "Elias replied about the bookshop by the marina.", time: "3 days ago", href: "chat.html?with=p8", read: true }
  ];

  const transactions = [
    { id: "AU-3102", type: "Video call", person: "Demo session", amount: 1800, status: "Available", date: "12 Oct 2026" },
    { id: "AU-3094", type: "Voice call", person: "Demo session", amount: 900, status: "Available", date: "11 Oct 2026" },
    { id: "AU-3088", type: "Text chat", person: "Demo session", amount: 420, status: "Pending", date: "10 Oct 2026" },
    { id: "AU-3071", type: "Video call", person: "Demo session", amount: 2400, status: "Available", date: "08 Oct 2026" },
    { id: "AU-3060", type: "Payout", person: "Aurelia Demo Bank ··2222", amount: -5000, status: "Paid", date: "04 Oct 2026" },
    { id: "AU-3044", type: "Text chat", person: "Demo session", amount: 260, status: "Pending", date: "02 Oct 2026" }
  ];

  const payouts = [
    { id: "AU-2041", amount: 2500, status: "Pending", requested: "16 Oct 2026", account: "····2222" },
    { id: "AU-1988", amount: 5000, status: "Paid", requested: "04 Oct 2026", account: "····2222" },
    { id: "AU-1880", amount: 1200, status: "Rejected", requested: "21 Sep 2026", account: "····2222" }
  ];

  const earnings = {
    total: 12840,
    pending: 2100,
    available: 10740,
    chats: 46,
    voice: 12,
    video: 7
  };

  const adminUsers = [
    { id: "u1", name: "Amelia Hart", email: "amelia@example.com", city: "Lisbon", status: "Active", verified: "Verified", reports: 0, joined: "02 Jan 2026", earning: false, gender: "Woman" },
    { id: "u2", name: "Noah Bennett", email: "noah@example.com", city: "Toronto", status: "Active", verified: "Verified", reports: 0, joined: "14 Jan 2026", earning: false, gender: "Man" },
    { id: "u3", name: "Sofia Rahman", email: "sofia@example.com", city: "Singapore", status: "Active", verified: "Pending review", reports: 0, joined: "20 Feb 2026", earning: true, gender: "Woman" },
    { id: "u4", name: "Julian Okoye", email: "julian@example.com", city: "London", status: "Active", verified: "Verified", reports: 1, joined: "01 Mar 2026", earning: false, gender: "Man" },
    { id: "u5", name: "Hana Sato", email: "hana@example.com", city: "Kyoto", status: "Active", verified: "Action required", reports: 0, joined: "18 Mar 2026", earning: false, gender: "Woman" },
    { id: "u6", name: "Mateo Alvarez", email: "mateo@example.com", city: "Mexico City", status: "Suspended", verified: "Verified", reports: 3, joined: "22 Mar 2026", earning: false, gender: "Man" },
    { id: "u7", name: "Priya Nair", email: "priya@example.com", city: "Bengaluru", status: "Active", verified: "Verified", reports: 0, joined: "02 Apr 2026", earning: true, gender: "Woman" },
    { id: "u8", name: "Elias Marin", email: "elias@example.com", city: "Barcelona", status: "Active", verified: "Verified", reports: 0, joined: "19 Apr 2026", earning: false, gender: "Man" },
    { id: "u9", name: "Chloe Dubois", email: "chloe@example.com", city: "Lyon", status: "Active", verified: "Pending review", reports: 0, joined: "30 May 2026", earning: false, gender: "Woman" },
    { id: "u10", name: "Omar Farouk", email: "omar@example.com", city: "Dubai", status: "Active", verified: "Not started", reports: 2, joined: "08 Jun 2026", earning: false, gender: "Man" },
    { id: "u11", name: "Lena Vogt", email: "lena@example.com", city: "Berlin", status: "Active", verified: "Verified", reports: 0, joined: "15 Jul 2026", earning: false, gender: "Woman" },
    { id: "u12", name: "Caleb Brooks", email: "caleb@example.com", city: "Austin", status: "Active", verified: "Verified", reports: 0, joined: "01 Aug 2026", earning: false, gender: "Man" },
    { id: "u13", name: "Alex Rivera", email: "alex.rivera@example.com", city: "Mumbai", status: "Active", verified: "Verified", reports: 0, joined: "12 Aug 2026", earning: false, gender: "Man" },
    { id: "u14", name: "Nora Ibrahim", email: "nora@example.com", city: "Amman", status: "Active", verified: "Pending review", reports: 1, joined: "02 Sep 2026", earning: true, gender: "Woman" },
    { id: "u15", name: "Hugo Klein", email: "hugo@example.com", city: "Vienna", status: "Active", verified: "Action required", reports: 0, joined: "19 Sep 2026", earning: false, gender: "Man" },
    { id: "u16", name: "Aisha Bello", email: "aisha@example.com", city: "Lagos", status: "Active", verified: "Verified", reports: 0, joined: "28 Sep 2026", earning: true, gender: "Woman" }
  ];

  const reports = [
    { id: "r1", reporter: "Member 1842", target: "Mateo Alvarez", reason: "Spam", status: "Open", date: "15 Oct 2026" },
    { id: "r2", reporter: "Member 2201", target: "Omar Farouk", reason: "Fake profile", status: "Open", date: "14 Oct 2026" },
    { id: "r3", reporter: "Member 0991", target: "Julian Okoye", reason: "Harassment", status: "Reviewing", date: "12 Oct 2026" },
    { id: "r4", reporter: "Member 3310", target: "Nora Ibrahim", reason: "Spam", status: "Open", date: "11 Oct 2026" },
    { id: "r5", reporter: "Member 4412", target: "Mateo Alvarez", reason: "Other", status: "Dismissed", date: "02 Oct 2026" },
    { id: "r6", reporter: "Member 1288", target: "Omar Farouk", reason: "Fake profile", status: "Action taken", date: "28 Sep 2026" }
  ];

  const moderation = [
    { id: "m1", name: "Hana Sato", item: "Public photo 2", note: "Mask preview looks uneven. Ask for a clearer portrait.", status: "Needs review" },
    { id: "m2", name: "Omar Farouk", item: "Bio", note: "Contains an off-platform contact request.", status: "Needs review" },
    { id: "m3", name: "Hugo Klein", item: "Public photo 1", note: "Face band is fully covered. Confirm the member intended that.", status: "Needs review" },
    { id: "m4", name: "Nora Ibrahim", item: "Display name", note: "Name matches payout account in the demo ledger.", status: "Cleared" }
  ];

  const replies = [
    "That sounds lovely. Tell me more.",
    "I am free after seven most evenings.",
    "Ha, I thought the same thing.",
    "Let's keep it to neighborhoods for now. Safer that way.",
    "I just sent a voice-call preview from the demo. Nothing is actually ringing."
  ];

  return {
    img,
    places,
    languages,
    interests,
    currencies,
    profiles,
    sampleProfile,
    conversations,
    notifications,
    transactions,
    payouts,
    earnings,
    adminUsers,
    reports,
    moderation,
    replies,
    demoOtp: "482913"
  };
})();
