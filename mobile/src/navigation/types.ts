export type LegalDocParam =
  | 'about'
  | 'terms'
  | 'privacy'
  | 'refund'
  | 'payment'
  | 'guidelines'
  | 'safety'
  | 'support'
  | 'delete-account';

export type AuthStackParamList = {
  Welcome: undefined;
  Login: undefined;
  Register: undefined;
  AdminLogin: undefined;
  Legal: { doc: LegalDocParam };
};

export type RegisterStackParamList = {
  RegisterWizard: undefined;
  Legal: { doc: LegalDocParam };
};

export type AppTabParamList = {
  Home: { focusPremium?: boolean } | undefined;
  Chats: undefined;
  Recent: undefined;
  Profile: undefined;
  /** Hidden tab — keeps AppTopBar + footer visible when opened from the earn chip. */
  Earnings: undefined;
};

export type AppStackParamList = {
  Tabs: { screen?: keyof AppTabParamList } | undefined;
  ProfileDetail: {
    id: number;
    /** Optional preview so the screen paints before the network returns. */
    name?: string;
    photo?: string;
    age?: number | null;
    city?: string | null;
    preview?: import('../types').ProfileCard;
  };
  Connections: undefined;
  EditProfile:
    | { initialStep?: 'photos' | 'profile' | 'preferences' | 'live' | 'earn' }
    | undefined;
  ChatThread: { id: number; name?: string; profileId?: number } |
    { id?: undefined; name?: string; profileId: number };
  TalkPay: {
    action: 'chat' | 'call' | 'video';
    profileId?: number;
    profileName?: string;
    conversationId?: number;
  };
  Call: {
    kind: 'audio' | 'video';
    profileId: number;
    profileName?: string;
    callId?: number;
    /** caller = this session was already started (random call). */
    role?: 'caller' | 'callee';
    initialAgora?: AgoraJoinInfo | null;
  };
  Legal: {
    doc: LegalDocParam;
  };
  Blocklist: undefined;
  Warnings: undefined;
  Support: { tab?: 'new' | 'tickets' } | undefined;
  SupportChat: { id?: number } | undefined;
  SupportTicket: { id: number };
  /** Header bell — notifications / alerts (not the Recent tab). */
  Alerts: undefined;
  PrivacyPermissions: undefined;
  ReferralDashboard: undefined;
};

export type AdminStackParamList = {
  AdminMembers: undefined;
  AdminMemberDetail: { id: string };
  AdminCoinSettings: undefined;
  AdminAccounts: undefined;
};
import type { AgoraJoinInfo } from '../api/calls';

