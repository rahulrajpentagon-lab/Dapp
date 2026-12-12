import { appErrorMessage } from '../utils/appFailure';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { fetchReferralDashboard } from '../api/referrals';
import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AppTopBar } from '../components/AppTopBar';
import { LogoutConfirmSheet } from '../components/LogoutConfirmSheet';
import { Surface } from '../components/Surface';
import { deleteMyAccount, updateProfileSettings } from '../api/profile';
import { useAppStats } from '../context/AppStatsContext';
import { useAuth } from '../context/AuthContext';
import { openLegalDoc } from '../navigation/openLegal';
import type { AppStackParamList } from '../navigation/types';
import { useTabBarClearance } from '../hooks/useTabBarClearance';
import { SUPPORT_EMAIL } from '../content/legalDocs';
import { colors, radius, shared, spacing } from '../theme/styles';
import { profileImageSource } from '../utils/profilePhotos';

const APP_BUILD_LABEL = `v${Constants.expoConfig?.version || '1.0.0'} (${Constants.expoConfig?.android?.versionCode || Constants.nativeBuildVersion || '—'})`;

type RowProps = {
  icon: keyof typeof Ionicons.glyphMap;
  iconTone?: string;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  danger?: boolean;
  trailing?: React.ReactNode;
};

function SettingsRow({ icon, iconTone, title, subtitle, onPress, danger, trailing }: RowProps) {
  const body = (
    <>
      <View style={[styles.rowIcon, danger && styles.rowIconDanger, iconTone ? { backgroundColor: iconTone } : null]}>
        <Ionicons name={icon} size={18} color={danger ? colors.danger : '#fff'} />
      </View>
      <View style={styles.rowCopy}>
        <Text style={[styles.rowTitle, danger && styles.rowTitleDanger]}>{title}</Text>
        {subtitle ? <Text style={styles.rowSub}>{subtitle}</Text> : null}
      </View>
      {trailing ?? <Ionicons name="chevron-forward" size={18} color={colors.softText} />}
    </>
  );

  if (!onPress) {
    return <View style={styles.rowItem}>{body}</View>;
  }

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.rowItem, pressed && styles.rowPressed]}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      {body}
    </Pressable>
  );
}

export function SettingsScreen() {
  const { supportChat } = useAppStats();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { user, logout, refresh, setUser } = useAuth();
  useFocusEffect(
    useCallback(() => {
      void refresh();
      if (user?.gender === 'Woman') {
        void fetchReferralDashboard()
          .then((dash) => {
            if (dash.rewardAmountInr > 0) setReferralRewardInr(dash.rewardAmountInr);
          })
          .catch(() => undefined);
      }
    }, [refresh, user?.gender]),
  );
  const tabClearance = useTabBarClearance();
  const [busy, setBusy] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [dndBusy, setDndBusy] = useState(false);
  const [readyBusy, setReadyBusy] = useState(false);
  const [readyHint, setReadyHint] = useState('');
  const [referralRewardInr, setReferralRewardInr] = useState(20);
  const photo = user?.photos?.[0];
  const isMan = user?.gender === 'Man';
  const isWoman = user?.gender === 'Woman';
  const location = [user?.city, user?.state, user?.country].filter(Boolean).join(' · ');
  const doNotDisturb = Boolean(
    user?.settings && typeof user.settings === 'object' && (user.settings as { doNotDisturb?: boolean }).doNotDisturb,
  );
  const readyPrefs = {
    chat: user?.chat !== false,
    voice: !!user?.voice,
    video: !!user?.video,
  };

  const openEdit = () => navigation.navigate('EditProfile');
  const openPhotosPrivacy = () =>
    navigation.navigate('EditProfile', { initialStep: 'photos' });

  const toggleDnd = async (next: boolean) => {
    if (dndBusy || !user) return;
    setDndBusy(true);
    const prevSettings =
      user.settings && typeof user.settings === 'object' ? { ...user.settings } : {};
    setUser({ ...user, settings: { ...prevSettings, doNotDisturb: next } });
    try {
      const res = await updateProfileSettings({
        settings: { ...prevSettings, doNotDisturb: next },
      });
      setUser(res.user);
    } catch (e) {
      setUser({ ...user, settings: prevSettings });
      const message = appErrorMessage(e, 'Try again.');
      if (message) Alert.alert('Could not update', message);
    } finally {
      setDndBusy(false);
    }
  };

  const toggleReady = async (key: 'chat' | 'voice' | 'video') => {
    if (!user || !isWoman || readyBusy) return;
    const next = {
      chat: key === 'chat' ? !readyPrefs.chat : readyPrefs.chat,
      voice: key === 'voice' ? !readyPrefs.voice : readyPrefs.voice,
      video: key === 'video' ? !readyPrefs.video : readyPrefs.video,
    };
    if (!next.chat && !next.voice && !next.video) {
      setReadyHint('Please keep at least one communication option enabled.');
      return;
    }
    setReadyHint('');
    setReadyBusy(true);
    const previous = { chat: readyPrefs.chat, voice: readyPrefs.voice, video: readyPrefs.video };
    setUser({ ...user, ...next });
    try {
      const res = await updateProfileSettings(next);
      setUser(res.user);
    } catch (e) {
      setUser({ ...user, ...previous });
      setReadyHint(appErrorMessage(e, 'Please keep at least one communication option enabled.'));
    } finally {
      setReadyBusy(false);
    }
  };

  const doLogout = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await logout();
      setLogoutOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const doDeleteAccount = () => {
    Alert.alert(
      'Delete account?',
      'This permanently removes your profile from Discover. Unused wallet balance is forfeited. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              if (busy) return;
              setBusy(true);
              try {
                await deleteMyAccount();
                await logout();
              } catch (e) {
                const message = appErrorMessage(e, 'Try again or email support.');
                if (message) Alert.alert('Could not delete', message);
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ],
    );
  };

  const supportRows = useMemo(
    () =>
      [
        {
          icon: 'information-circle' as const,
          tone: '#eab308',
          title: 'About Ixoya',
          subtitle: `${APP_BUILD_LABEL} · What the app is and who operates it.`,
          onPress: () => openLegalDoc(navigation, 'about'),
        },
        {
          icon: 'document-text' as const,
          tone: '#f5a524',
          title: 'Terms & Conditions',
          subtitle: 'Read our terms and conditions.',
          onPress: () => openLegalDoc(navigation, 'terms'),
        },
        {
          icon: 'shield-checkmark' as const,
          tone: '#a78bfa',
          title: 'Privacy Policy',
          subtitle: 'How we collect and use your data.',
          onPress: () => openLegalDoc(navigation, 'privacy'),
        },
        {
          icon: 'card' as const,
          tone: '#06b6d4',
          title: 'Wallet & Payment Terms',
          subtitle: 'INR wallet, billing, and Play Store payments.',
          onPress: () => openLegalDoc(navigation, 'payment'),
        },
        {
          icon: 'cash' as const,
          tone: '#22c55e',
          title: 'Refund & Cancellation',
          subtitle: 'Request refunds and cancellations.',
          onPress: () => openLegalDoc(navigation, 'refund'),
        },
        {
          icon: 'shield-checkmark-outline',
          tone: '#7ddeb0',
          title: 'Child Safety Standards',
          subtitle: 'Adults-only policy and reporting',
          onPress: () => {
            void Linking.openURL('https://ixoya.com/child-safety').catch(() => {
              Alert.alert('Could not open the page', 'Visit ixoya.com/child-safety.');
            });
          },
        },
        {
          icon: 'clipboard' as const,
          tone: '#3b82f6',
          title: 'Community Guidelines',
          subtitle: 'Policies and community standards.',
          onPress: () => openLegalDoc(navigation, 'guidelines'),
        },
        {
          icon: 'heart' as const,
          tone: '#fb7185',
          title: 'Safety Centre',
          subtitle: 'Stay safe while chatting and calling.',
          onPress: () => openLegalDoc(navigation, 'safety'),
        },
        {
          icon: 'chatbubbles' as const,
          tone: '#38bdf8',
          title: 'Contact Support',
          subtitle: 'Submit an issue and get a ticket number.',
          onPress: () => navigation.navigate('Support', { tab: 'new' }),
        },
        {
          icon: 'list' as const,
          tone: '#a78bfa',
          title: 'My Support Tickets',
          subtitle: 'Track status and support replies.',
          onPress: () => navigation.navigate('Support', { tab: 'tickets' }),
        },
        {
          icon: 'mail' as const,
          tone: '#94a3b8',
          title: 'Support',
          subtitle: `Contact ${SUPPORT_EMAIL}`,
          onPress: () => openLegalDoc(navigation, 'support'),
        },
        {
          icon: 'trash-outline' as const,
          tone: '#64748b',
          title: 'Delete account info',
          subtitle: 'How account deletion works.',
          onPress: () => openLegalDoc(navigation, 'delete-account'),
        },
        {
          icon: 'information-circle' as const,
          tone: '#f97316',
          title: 'My Warnings',
          subtitle: 'View warnings from admins.',
          onPress: () => navigation.navigate('Warnings'),
        },
        {
          icon: 'people' as const,
          tone: '#ef4444',
          title: 'My Blocklist',
          subtitle: 'See and unblock people.',
          onPress: () => navigation.navigate('Blocklist'),
        },
      ] as const,
    [navigation],
  );

  return (
    <View style={shared.screen}>
      <AppTopBar />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: tabClearance }]}>
        <View style={styles.pageHead}>
          <View style={styles.pageIcon}>
            <Ionicons name="person" size={22} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.pageTitle}>My Profile</Text>
            <Text style={styles.pageSub}>Manage your account & preferences</Text>
          </View>
          {supportChat?.enabled !== false && (
            <Pressable accessibilityRole="button" accessibilityLabel="Help and support"
              onPress={() => navigation.navigate('SupportChat')} style={styles.helpButton}>
              <Ionicons name="headset-outline" size={16} color={colors.accent} />
              <Text style={{ color: colors.accent, fontWeight: '700' }}>Help{supportChat?.unread ? ' (' + supportChat.unread + ')' : ''}</Text>
            </Pressable>
          )}
        </View>

        <Pressable
          onPress={openEdit}
          style={({ pressed }) => [styles.heroCard, pressed && styles.heroPressed]}
          accessibilityRole="button"
          accessibilityLabel="Edit your profile"
        >
          <Image source={profileImageSource(photo, user?.gender)} style={styles.avatar} />
          <View style={styles.heroCopy}>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>
                {user?.name || 'Member'}
              </Text>
              {user?.verified ? (
                <Ionicons name="checkmark-circle" size={18} color={colors.success} />
              ) : null}
            </View>
            <Text style={styles.email} numberOfLines={1}>
              {user?.email || 'No email'}
            </Text>
            <Text style={styles.meta} numberOfLines={2}>
              {[user?.gender, user?.maritalStatus, location].filter(Boolean).join(' · ') ||
                'Complete your profile'}
            </Text>
            {user?.gender === 'Woman' ? (
              <View style={[styles.verificationChip, user.verified && styles.verifiedChip]}>
                <Text style={[styles.verificationChipText, user.verified && styles.verifiedChipText]}>
                  {user.verified ? 'Verified' : 'Under verification'}
                </Text>
              </View>
            ) : null}
            <View style={styles.editChip}>
              <Ionicons name="create-outline" size={14} color={colors.accentText} />
              <Text style={styles.editChipText}>Tap to edit profile</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.softText} />
        </Pressable>

        {isWoman ? (
          <View style={styles.readyCard}>
            <View style={styles.readyTitleRow}>
              <Text style={styles.readyTitle}>Communication Preferences</Text>
              <Ionicons name="information-circle-outline" size={16} color={colors.muted} />
            </View>
            <View style={styles.readyRow}>
              {(
                [
                  { key: 'chat' as const, label: 'Chat', icon: 'chatbubble-ellipses' as const },
                  { key: 'voice' as const, label: 'Audio Call', icon: 'call' as const },
                  { key: 'video' as const, label: 'Video Call', icon: 'videocam' as const },
                ] as const
              ).map((option) => {
                const on = readyPrefs[option.key];
                return (
                  <Pressable
                    key={option.key}
                    onPress={() => void toggleReady(option.key)}
                    disabled={readyBusy}
                    style={[styles.readyChip, on ? styles.readyChipOn : styles.readyChipOff]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${option.label} ${on ? 'enabled' : 'disabled'}`}
                  >
                    <View style={styles.readyIconRow}>
                      <Ionicons name={option.icon} size={15} color={on ? '#14532d' : '#7f1d1d'} />
                      {on ? (
                        <View style={styles.readyCheck}>
                          <Ionicons name="checkmark" size={9} color="#fff" />
                        </View>
                      ) : null}
                    </View>
                    <Text style={[styles.readyChipText, on ? styles.readyChipTextOn : styles.readyChipTextOff]}>
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {readyHint ? <Text style={styles.readyHint}>{readyHint}</Text> : null}
          </View>
        ) : null}

        {isWoman ? (
          <View style={styles.referCard}>
            <Text style={styles.referTitle}>Invite Friends. Earn Together!</Text>
            <Text style={styles.referSub}>
              {`Earn ₹${Math.round(referralRewardInr)} for Every Successful Referral.`}
            </Text>
            <View style={styles.referActions}>
              <Pressable
                style={styles.referPrimary}
                onPress={() => {
                  void (async () => {
                    try {
                      const dash = await fetchReferralDashboard();
                      await Share.share({
                        message: `Join Ixoya with my code ${dash.code}. ${dash.link || ''}`.trim(),
                      });
                    } catch (e) {
                      const message = appErrorMessage(e, 'Could not open share sheet.');
                      if (message) Alert.alert('Refer & Earn', message);
                    }
                  })();
                }}
              >
                <Text style={styles.referPrimaryText}>Refer & Earn</Text>
              </Pressable>
              <Pressable
                style={styles.referSecondary}
                onPress={() => navigation.navigate('ReferralDashboard')}
              >
                <Text style={styles.referSecondaryText}>My Referrals</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {isMan ? (
          <Pressable
            onPress={() => navigation.navigate('TalkPay', { action: 'chat' })}
            style={({ pressed }) => [styles.coinCardWrap, pressed && styles.coinCardPressed]}
            accessibilityRole="button"
            accessibilityLabel="Recharge wallet in rupees"
          >
            <LinearGradient
              colors={['#3a1a28', '#1a0c14', '#241018']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.coinCard}
            >
              <View style={styles.coinGlow} pointerEvents="none" />
              <View style={styles.coinRow}>
                <View style={styles.coinBadge}>
                  <Ionicons name="wallet-outline" size={28} color={colors.accentBright} />
                </View>
                <View style={styles.coinCopy}>
                  <Text style={styles.coinLabel}>Wallet balance · INR</Text>
                  <Text style={styles.coinBalance}>
                    ₹{Number(user?.coins ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </Text>
                </View>
                <View style={styles.buyPill}>
                  <Ionicons name="add" size={16} color="#2a0a14" />
                  <Text style={styles.buyPillText}>Buy</Text>
                </View>
              </View>
            </LinearGradient>
          </Pressable>
        ) : null}

        <Text style={styles.sectionTitle}>Settings & Support</Text>
        <Surface style={styles.card}>
          <SettingsRow
            icon="heart"
            iconTone="#fb7185"
            title="Liked members"
            subtitle="View people you liked and people who liked you."
            onPress={() => navigation.navigate('Connections')}
          />
        </Surface>
        <Surface style={styles.card}>
          {supportRows.map((row, i) => (
            <React.Fragment key={row.title}>
              {i > 0 ? <View style={styles.divider} /> : null}
              <SettingsRow
                icon={row.icon}
                iconTone={row.tone}
                title={row.title}
                subtitle={row.subtitle}
                onPress={row.onPress}
              />
            </React.Fragment>
          ))}
          <View style={styles.divider} />
          <SettingsRow
            icon="notifications-off"
            iconTone="#ec4899"
            title="Do Not Disturb"
            subtitle="Mute incoming notifications."
            trailing={
              <Switch
                value={doNotDisturb}
                onValueChange={(v) => void toggleDnd(v)}
                disabled={dndBusy}
                trackColor={{ false: '#3a2a34', true: '#ff8fab' }}
                thumbColor={doNotDisturb ? '#fff' : '#f4f3f4'}
              />
            }
          />
          <View style={styles.divider} />
          <SettingsRow
            icon="notifications"
            iconTone="#db2777"
            title="Manage Notifications"
            subtitle="View recent activity and preferences."
            onPress={() => navigation.navigate('Alerts')}
          />
          <View style={styles.divider} />
          <SettingsRow
            icon="settings"
            iconTone="#3b82f6"
            title="Settings"
            subtitle="Photos, bio, privacy, and account details."
            onPress={openEdit}
          />
        </Surface>

        <Surface style={styles.card}>
          <Text style={[shared.h3, styles.sectionLabel]}>Account</Text>
          <SettingsRow
            icon="images-outline"
            title="Photos & privacy"
            subtitle={
              user?.maskOn ? 'Face mask on for public viewers' : 'Clear photos for public viewers'
            }
            onPress={openPhotosPrivacy}
          />
          <View style={styles.divider} />
          <SettingsRow
            icon="shield-checkmark-outline"
            title="Privacy & Permissions"
            subtitle="Location, notifications, camera, and microphone"
            onPress={() => navigation.navigate('PrivacyPermissions')}
          />
          <View style={styles.divider} />
          <SettingsRow
            icon="trash-outline"
            title="Delete account"
            subtitle="Permanently remove your Ixoya account"
            onPress={doDeleteAccount}
            danger
          />
          <View style={styles.divider} />
          <SettingsRow
            icon="log-out-outline"
            title="Log out"
            subtitle="Sign out on this device"
            onPress={() => setLogoutOpen(true)}
            danger
          />
        </Surface>
      </ScrollView>

      <LogoutConfirmSheet
        visible={logoutOpen}
        busy={busy}
        onClose={() => {
          if (!busy) setLogoutOpen(false);
        }}
        onConfirm={() => {
          void doLogout();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  helpButton: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, minHeight: 44, borderRadius: 16, borderColor: colors.accent, borderWidth: 1 },
  pageHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  pageIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.plumMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageTitle: { color: colors.heading, fontSize: 20, fontWeight: '600' },
  readyCard: {
    borderRadius: radius.lg,
    padding: 12,
    gap: 10,
    backgroundColor: 'rgba(42, 18, 32, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255, 143, 171, 0.28)',
  },
  readyTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  readyTitle: { color: colors.heading, fontSize: 15, fontWeight: '600', flex: 1 },
  readyRow: { flexDirection: 'row', gap: 8 },
  readyChip: {
    flex: 1,
    minWidth: 0,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  readyChipOn: { backgroundColor: '#bbf7d0' },
  readyChipOff: { backgroundColor: '#fecaca' },
  readyIconRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  readyCheck: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#16a34a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  readyChipText: { fontSize: 11, fontWeight: '800', textAlign: 'center' },
  readyChipTextOn: { color: '#14532d' },
  readyChipTextOff: { color: '#7f1d1d' },
  readyHint: { color: '#fda4af', fontSize: 12, fontWeight: '600' },
  referCard: {
    borderRadius: radius.xl,
    padding: 16,
    gap: 8,
    backgroundColor: '#3a1228',
    borderWidth: 1,
    borderColor: '#fb718555',
  },
  referTitle: { color: colors.heading, fontSize: 16, fontWeight: '600' },
  referSub: { color: '#fda4af', fontSize: 13, fontWeight: '600' },
  referActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  referPrimary: {
    flexGrow: 1,
    minHeight: 42,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentBright,
    paddingHorizontal: 14,
  },
  referPrimaryText: { color: '#2a0a14', fontWeight: '800' },
  referSecondary: {
    minHeight: 42,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#fb7185',
    paddingHorizontal: 14,
  },
  referSecondaryText: { color: '#fb7185', fontWeight: '700' },
  pageSub: { color: colors.muted, fontSize: 13, marginTop: 2 },
  sectionTitle: {
    color: colors.heading,
    fontSize: 16,
    fontWeight: '600',
    marginTop: 4,
  },
  sectionLabel: { marginBottom: 4 },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.elev,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  heroPressed: { opacity: 0.92 },
  avatar: { width: 64, height: 64, borderRadius: 20 },
  fallback: {
    backgroundColor: colors.plumMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { color: '#fff', fontWeight: '800', fontSize: 22 },
  heroCopy: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { color: colors.heading, fontSize: 18, fontWeight: '800', flexShrink: 1 },
  email: { color: colors.muted, fontSize: 13 },
  meta: { color: colors.softText, fontSize: 12 },
  verificationChip: {
    marginTop: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#FFF0CC',
  },
  verificationChipText: { color: '#714800', fontSize: 12, fontWeight: '700' },
  verifiedChip: { backgroundColor: colors.elev },
  verifiedChipText: { color: colors.success },
  editChip: {
    marginTop: 6,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,75,145,0.12)',
  },
  editChipText: { color: colors.accentText, fontSize: 12, fontWeight: '700' },
  card: { paddingVertical: 6, paddingHorizontal: 8, gap: 0 },
  coinCardWrap: {
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(245, 193, 74, 0.28)',
    shadowColor: '#F5C14A',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  coinCardPressed: { opacity: 0.94, transform: [{ scale: 0.99 }] },
  coinCard: {
    paddingVertical: 18,
    paddingHorizontal: 16,
    position: 'relative',
    overflow: 'hidden',
  },
  coinGlow: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    right: -36,
    top: -48,
    backgroundColor: 'rgba(245, 193, 74, 0.14)',
  },
  coinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  coinBadge: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 193, 74, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 193, 74, 0.28)',
  },
  coinCopy: { flex: 1, gap: 2 },
  coinLabel: {
    color: 'rgba(255, 232, 196, 0.72)',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  coinBalance: {
    color: '#FFE8A8',
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  buyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#F5C14A',
  },
  buyPillText: {
    color: '#2a0a14',
    fontSize: 14,
    fontWeight: '800',
  },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  rowPressed: { opacity: 0.85 },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.plumMid,
  },
  rowIconDanger: { backgroundColor: 'rgba(239,68,68,0.18)' },
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: { color: colors.heading, fontWeight: '700', fontSize: 14 },
  rowTitleDanger: { color: colors.danger },
  rowSub: { color: colors.muted, fontSize: 12, lineHeight: 16 },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginLeft: 56,
  },
});
