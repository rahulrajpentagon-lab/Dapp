export type ProfileCard = {
  id: number;
  conversationId?: number | null;
  name: string;
  age: number | null;
  gender: string | null;
  city: string | null;
  country: string | null;
  state: string | null;
  district: string | null;
  languages: string[];
  education: string | null;
  occupation: string | null;
  maritalStatus: string | null;
  job: string | null;
  bio: string | null;
  interests: string[];
  interestLabels?: Record<string, string>;
  sharedInterests?: string[];
  interestMatchCount?: number;
  verified: boolean;
  online: boolean;
  busy?: boolean;
  availableToCall?: boolean;
  recentlyActive?: boolean;
  sameLanguage?: boolean;
  newMember?: boolean;
  compatibility: number;
  ratingAvg?: number | null;
  ratingCount?: number;
  why: string | null;
  connection: string | null;
  distance: string | null;
  distanceKm: number | null;
  lastActive: string | null;
  photos: string[];
  maskOn: boolean;
  /** True when API already serves a privacy-safe (blurred) photo for public viewers. */
  photoProtected?: boolean;
  /** Mutual like — shown with a Matched flag in Discover. */
  matched?: boolean;
  likedByMe?: boolean;
  chat: boolean;
  voice: boolean;
  video: boolean;
  videoStyle: string | null;
  rates: Record<string, unknown> | null;
};

/** Normalized face-mask oval for public privacy preview / server blur (0–1). */
export type MaskLayout = {
  cx: number;
  cy: number;
  scale: number;
};

export type UserProfile = ProfileCard & {
  email: string;
  phoneCode: string | null;
  phone: string | null;
  dob: string | null;
  earningJoined: boolean;
  legalName: string | null;
  bankName: string | null;
  accountNumber?: string | null;
  ifsc?: string | null;
  bankPhone?: string | null;
  bankVerificationStatus?: string | null;
  bankVerificationRemarks?: string | null;
  showEarnings?: boolean;
  totalEarningsInr?: number;
  ageMin: number | null;
  ageMax: number | null;
  prefDistance: number | null;
  prefLanguages: string[];
  prefEducation: string | null;
  prefMarital: string | null;
  selfieStatus: string | null;
  termsAccepted: boolean;
  talkPlan: string | null;
  coins: number;
  registrationComplete: boolean;
  latitude?: number | null;
  longitude?: number | null;
  locationSource?: string | null;
  locationAccuracy?: number | null;
  locationUpdatedAt?: string | null;
  settings: Record<string, unknown>;
  maskLayout?: MaskLayout | null;
  /** Per-photo mask ovals when multiple photos are masked. */
  maskLayouts?: MaskLayout[] | null;
};

export type RegisterMeta = {
  languages: string[];
  meetLanguages: string[];
  interests: string[];
  interestLabels?: Record<string, string>;
  education: string[];
  occupation: string[];
  maritalStatus: string[];
  regions: Record<string, string[]>;
  locations: Record<string, Record<string, string[]>>;
  countries: string[];
  phoneCodes: { code: string; label: string }[];
  talkPlans: { key: string; label: string; price: number }[];
  womanRates: {
    chat: number;
    voice: number;
    videoMask: number;
    videoOpen: number;
    currency: string;
    unit: string;
  };
  samplePhotos: string[];
};

export type TalkUsageSummary = {
  id: number;
  kind: 'chat' | 'audio' | 'video' | string;
  status: string;
  planKey?: string | null;
  peerId?: number | null;
  conversationId?: number | null;
  callSessionId?: number | null;
  startedAt?: string | null;
  endedAt?: string | null;
  durationSeconds: number;
  messageCount: number;
  messagesSent: number;
  messagesReceived: number;
};

export type ConversationSummary = {
  id: number;
  profile: ProfileCard;
  unread: number;
  lastMessage: {
    text: string;
    time: string;
    from: 'me' | 'them';
    type?: 'text' | 'call' | string;
  } | null;
  usage?: TalkUsageSummary | null;
};

export type ChatCallInfo = {
  kind: 'audio' | 'video' | string;
  status: 'ended' | 'missed' | string;
  durationSeconds: number;
  callSessionId?: number | null;
};

export type ChatMessage = {
  id: number;
  from: 'me' | 'them';
  type?: 'text' | 'call' | 'image' | 'voice' | string;
  text: string;
  time: string;
  /** Outgoing only: true when the peer has opened/read the message (blue ticks). */
  read?: boolean | null;
  image?: { url?: string | null; path?: string | null; locked?: boolean; viewedAt?: string | null } | null;
  voice?: { url?: string | null; durationMs?: number; playbacks?: number } | null;
  /** Server-enforced expiry for ephemeral chat content. */
  expiresAt?: string | null;
  /** Sender-only: media auto-removed from the recipient's chat. */
  deletedFromRecipient?: boolean | null;
  call?: ChatCallInfo | null;
};

export type AppNotification = {
  id: number;
  type: string;
  title: string;
  body: string;
  href: string | null;
  read: boolean;
  time: string;
};

export type DashboardData = {
  user: UserProfile;
  stats: {
    likes: number;
    matches: number;
    calls: number;
    chats: number;
    unread: number;
    unreadMessages?: number;
    showEarnings?: boolean;
    totalEarningsInr?: number;
  };
  earnings?: {
    showEarnings: boolean;
    totalEarningsInr: number;
    currency?: string;
  };
  notifications?: AppNotification[];
  profileComplete: number;
  recommended: ProfileCard[];
};
