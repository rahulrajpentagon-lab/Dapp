/** Public + in-app legal copy for Ixoya (Play Store / website). */
export const SUPPORT_EMAIL = 'info@ixoya.com';
export const COMPANY_NAME = 'ixoya.com';
export const APP_NAME = 'Ixoya';

export type LegalDocKey =
  | 'about'
  | 'terms'
  | 'privacy'
  | 'refund'
  | 'payment'
  | 'guidelines'
  | 'safety'
  | 'support'
  | 'delete-account';

export type LegalDoc = {
  key: LegalDocKey;
  title: string;
  updated: string;
  paragraphs: string[];
};

export const LEGAL_DOCS: Record<LegalDocKey, LegalDoc> = {
  about: {
    key: 'about',
    title: `About ${APP_NAME}`,
    updated: '10 November 2026',
    paragraphs: [
      `${APP_NAME} helps you find your match for marriage or friendship. It is operated by ${COMPANY_NAME}. Meet verified people, then chat or connect by voice or video when you are both ready.`,
      'Members can contact official Ixoya Support for free from My Profile. Only authorized staff handle support messages. Keep passwords, one-time codes and payment credentials out of support chat.',
      'Core features include Discover matching, private messaging, optional unrecorded one-to-one audio/video calls, an INR wallet with displayed per-message and per-minute charges, photo privacy masking, and live human verification.',
      `Website and Android app share the same account. Policies that apply to both: Terms, Privacy Policy, Wallet & Payment Terms, Refund & Cancellation, Community Guidelines, and Safety Centre.`,
      `Support: ${SUPPORT_EMAIL}.`,
    ],
  },
  terms: {
    key: 'terms',
    title: 'Terms & Conditions',
    updated: '10 November 2026',
    paragraphs: [
      `${APP_NAME} is operated by ${COMPANY_NAME}. By creating an account or using the website or mobile app, you agree to these Terms. If you do not agree, do not use ${APP_NAME}.`,
      `${APP_NAME} is for marriage or friendship. You confirm that your profile details (including date of birth and gender) are accurate and that you will not create an account for a minor.`,
      'You are responsible for activity on your account. Keep your login OTP and device secure. Do not share accounts, impersonate others, or upload content you do not have rights to use.',
      'Paid messages are charged at the displayed INR rate when sent. One-to-one audio/video calls are unrecorded; the displayed INR per-minute rate is charged for connected time. Wallet balance and ledger are shown in INR. Communicator earnings and the admin share are calculated using the published rates and split.',
      `${COMPANY_NAME} may suspend or terminate accounts for fraud, harassment, spam, illegal activity, payment abuse, or violation of Community Guidelines. We may update these Terms; continued use after an update means you accept the revised Terms.`,
      `Questions: ${SUPPORT_EMAIL}.`,
    ],
  },
  privacy: {
    key: 'privacy',
    title: 'Privacy Policy',
    updated: '10 December 2026',
    paragraphs: [
      `This Privacy Policy explains how ${COMPANY_NAME} (“we”) collects and uses personal data when you use ${APP_NAME} on web or mobile.`,
      'We collect account and profile data (email, display name, date of birth, gender, supplied phone and location fields, photos, bio, language, interests and preferences), verification media and results, device/app information, and usage records. Communication records can include text, shared images, voice notes, participant IDs, image-view and voice-playback events, reports, blocks, call signalling, call type, status, timestamps and connected duration.',
      'We use this information to authenticate members, run matching and discovery, deliver private communications, apply automatic deletion controls, provide report and block tools, moderate content, send service notices, prevent fraud and abuse, and meet legal requirements. Messages are disclosed to their participants; do not share information you are not comfortable giving to another member.',
      'Each text message receives an automatic deletion time from backend ChatPrivacy settings. A shared image remains locked until opened; the receiver’s first opening starts the admin-configured view timer, after which expiry processing deletes the message record and stored chat image. Sender preview does not start that timer. Voice notes are deleted after the receiver reaches the admin-configured playback limit. These settings can change.',
      'Receiver-specific user-ID watermarking is being shipped and, where enabled, identifies the intended receiver on displayed images. It discourages redistribution but cannot guarantee that content will not be copied. Profile photo masking is also a display control, not a guarantee that an original can never be accessed.',
      `${APP_NAME} uses best-effort operating-system restrictions against screenshots and screen recording in the mobile app, including during calls, and discourages common capture actions on the website. Protections vary by device and browser and can be bypassed. We cannot fully prevent someone from photographing another device’s screen.`,
      'Voice notes are stored for delivery under the configured playback limit. Live audio and video calls use real-time providers such as Agora for media transport. Ixoya does not intentionally record or store call audio or video. We retain operational and billing records such as participant IDs, signalling, provider/channel identifiers, call type, status, timestamps, connected duration, rates, wallet charges, usage and call summaries.',
      'Wallet and financial data can include order and payment status, wallet and usage ledgers, communicator earnings, supplied legal and bank details, bank-verification status, withdrawal requests and payout references. When the referral programme for eligible women is made available, we may track referral codes or links, referrer and referred account IDs, eligibility and progress events, reward status and value, and anti-fraud checks. A coming-soon programme does not mean rewards have accrued.',
      'Members can report or block accounts. Authorised staff may review report details, referenced messages and service records and may remove content or restrict accounts. Reported content or media may be preserved in restricted moderation evidence storage with audit records for safety investigations, child-safety reporting, fraud prevention, legal claims or lawful requests, even if the ordinary message would otherwise expire.',
      'We request camera, microphone, photo-library, notifications or foreground-location permission only when a related feature needs it. You can refuse or withdraw optional permissions, but affected features may stop working. Starting a recording, upload or call instructs us to process that media for the feature; it does not give another member permission to reuse it.',
      'We share data as needed with providers for hosting, storage, email, notifications, media delivery, real-time calls and payment or payouts, and with authorised personnel, advisers or authorities where necessary for moderation, disputes, security or law. Providers and banks process transaction data under their own policies. We do not sell personal information and do not claim end-to-end encryption.',
      'You may update available profile information, change device permissions, request access or correction, and request account deletion. The current deletion action anonymises core profile data, clears displayed photos and location/contact fields, revokes tokens and resets wallet credits, but does not automatically erase every message, media file, verification record, bank field, report, referral entry, earnings ledger or financial/withdrawal record.',
      'Automatically expiring communications follow their timers or playback limits unless reported content is preserved for safety. Financial, payout, referral reward, fraud, moderation, dispute, accounting and legal records may be retained for as long as reasonably required by those purposes or applicable law. No complete record-by-record timetable is published, and deletion from backups may not be immediate.',
      'Support chat stores messages, submitted photos or voice notes, and case activity to handle your request. Authorized support staff can access your conversation. Support chat has its own retention period after resolution or closure, and does not use member-to-member chat expiry timers.',
      `Contact for privacy requests: ${SUPPORT_EMAIL}.`,
    ],
  },
  refund: {
    key: 'refund',
    title: 'Refund & Cancellation',
    updated: '10 November 2026',
    paragraphs: [
      'Wallet recharges are digital services. Once an INR amount is credited to your wallet, it is generally non-refundable except where required by law or described below.',
      'You may request a review if you were charged twice, the payment succeeded but wallet credit was not added, or a technical fault prevented delivery. Completed chat messages and call minutes that were successfully delivered are not refundable.',
      'For purchases made through Google Play (when Play Billing is enabled), refunds also follow Google Play’s refund policies and may need to be requested in the Play Store.',
      `To request a refund, email ${SUPPORT_EMAIL} from your registered email within 48 hours of the charge. Include purchase time, amount (₹), platform (Android / website), and a short description of the issue.`,
      'Approved refunds are returned to the original payment method when possible. Processing times depend on your bank or store platform.',
    ],
  },
  payment: {
    key: 'payment',
    title: 'Wallet & Payment Terms',
    updated: '10 November 2026',
    paragraphs: [
      `${APP_NAME} provides an INR wallet used for paid messages and audio/video calls. The exact wallet credit and charge are shown in Indian Rupees (₹) before payment or use. Wallet funds are not transferable between users.`,
      'Charges for messages and per-minute calls are displayed in the app and may change. Women earners may receive a share of talk revenue per the rates and split shown in Wallet settings; payouts require valid bank details and are subject to review.',
      'On Android, wallet recharges use Google Play Billing. Website recharges use the configured website payment provider. The wallet receives the exact INR amount only after the provider confirms the payment.',
      'You authorize the relevant payment provider to charge the selected INR amount. Taxes, if applicable, will be shown or included as required.',
      'Wallet funds remain available while your account is active. If you delete your account, unused wallet funds are handled subject to applicable law and refund rules.',
      `Chargebacks or payment disputes filed in bad faith may lead to account suspension. Support: ${SUPPORT_EMAIL}. Also see Refund & Cancellation.`,
    ],
  },
  guidelines: {
    key: 'guidelines',
    title: 'Community Guidelines',
    updated: '10 November 2026',
    paragraphs: [
      'Be respectful. No hate speech, threats, harassment, stalking, or non-consensual sharing of private media.',
      'Child sexual abuse and exploitation are prohibited. Do not upload, request, or share sexual content involving anyone under 18. We remove that content, permanently ban the account, and report it to the appropriate authorities. Report it in the app or email info@ixoya.com.',
      'Do not solicit money outside the app, run scams, impersonate others, or create fake / duplicate profiles.',
      'Use report and block tools when someone breaks these rules. We may warn, restrict features, suspend, or permanently ban accounts.',
      `Serious safety concerns: email ${SUPPORT_EMAIL} with details and screenshots when possible.`,
    ],
  },
  safety: {
    key: 'safety',
    title: 'Safety Centre',
    updated: '10 November 2026',
    paragraphs: [
      `Tell a trusted family member before you meet someone from ${APP_NAME} in person, and never send money or OTPs to people you do not know offline.`,
      'Use live verification and report tools. Block anyone who makes you uncomfortable. Do not share your address, banking OTPs, or intimate images with strangers.',
      'Video and voice calls are optional. You can leave a call at any time. Face masking options help control how photos appear publicly.',
      `If you believe you are in immediate danger, contact local emergency services first, then inform us at ${SUPPORT_EMAIL}.`,
    ],
  },
  support: {
    key: 'support',
    title: 'Support & Contact',
    updated: '10 November 2026',
    paragraphs: [
      `For account help, payments, refunds, safety reports, or privacy requests, email ${SUPPORT_EMAIL} from your registered email address.`,
      'Include your registered email, a short description, and (for payments) the time and amount of the charge.',
      `Operator: ${COMPANY_NAME}. App: ${APP_NAME}.`,
    ],
  },
  'delete-account': {
    key: 'delete-account',
    title: 'Delete Account',
    updated: '10 December 2026',
    paragraphs: [
      `You can request deletion while signed in on the ${APP_NAME} app or website: open Profile or Settings, choose Delete account, read the confirmation and confirm. The service revokes access tokens, removes the profile from active use and cannot offer a self-service undo.`,
      `If you cannot use the app or website control, email ${SUPPORT_EMAIL}, preferably from your registered address, with subject “Delete my Ixoya account”. Include your account identifier and say whether you request account closure, review of retained data, or both. Support may verify ownership; never provide your password or OTP.`,
      'Before deleting, resolve open recharge/refund disputes, bank-verification reviews, recorded communicator earnings, pending withdrawals and earned referral rewards with support. Self-service deletion resets wallet credits to zero; it does not automatically refund wallet balance, submit or complete a withdrawal, or convert earnings or referral rewards to cash. Lawfully payable recorded amounts are not declared automatically forfeited.',
      'The current action replaces the account email and names with deletion placeholders, clears displayed photos, biography, phone, city, state and district, removes the profile from active use, marks the account deleted, resets wallet credits and revokes access tokens.',
      'Text messages continue to delete under the backend text timer. Shared images delete after the receiver’s configured view timer, and voice notes after the configured playback limit. Closing the account does not accelerate every timer, erase copies retained by recipients, or override preservation of reported content. Contact support to request review of remaining messages, media or verification records.',
      'We may retain the minimum records reasonably needed for purchases, wallet/usage ledgers, earnings, bank verification, withdrawals and payout references, referral attribution/progress/rewards, refunds, chargebacks, tax/accounting, fraud/security investigations, support history and law. Bank snapshots or payout-verification records may remain with financial records.',
      'Reports, referenced messages or media, moderation evidence and audit history may be retained in restricted storage for safety, child-safety duties, disputes, legal claims or lawful requests even when ordinary content would expire.',
      'Self-service closure is applied when confirmed. No fixed voluntary deadline is published for manually reviewed email requests, each retained category or every backup cycle; support will provide an expected processing date and explain any limitation, while mandatory data-protection deadlines still apply. Account deletion cannot be undone.',
    ],
  },
};

export const PUBLIC_LEGAL_PATHS: { path: string; key: LegalDocKey; label: string }[] = [
  { path: '/about', key: 'about', label: 'About' },
  { path: '/terms', key: 'terms', label: 'Terms' },
  { path: '/privacy', key: 'privacy', label: 'Privacy' },
  { path: '/refund', key: 'refund', label: 'Refunds' },
  { path: '/payment', key: 'payment', label: 'Payments' },
  { path: '/guidelines', key: 'guidelines', label: 'Guidelines' },
  { path: '/safety', key: 'safety', label: 'Safety' },
  { path: '/support', key: 'support', label: 'Support' },
  { path: '/delete-account', key: 'delete-account', label: 'Delete account' },
];
