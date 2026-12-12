import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import { Brand } from './Brand';
import { updateProfileSettings } from '../api/profile';
import { useAuth } from '../context/AuthContext';
import { useAppStats } from '../context/AppStatsContext';
import { useSystemTopInset } from '../hooks/useSystemTopInset';
import { colors } from '../theme/styles';
import { profileImageSource } from '../utils/profilePhotos';

type Props = {
  showSearch?: boolean;
  onSearchPress?: () => void;
};

/** Matches Ixoya `.topbar` */
export function AppTopBar({ showSearch, onSearchPress }: Props) {
  const topInset = useSystemTopInset();
  const { width } = useWindowDimensions();
  const compact = width < 370;
  const navigation = useNavigation<any>();
  const { user, setUser } = useAuth();
  const { unread, todayEarningsInr } = useAppStats();
  const photo = user?.photos?.[0];
  const name = (user?.name || 'Member').split(' ')[0];
  const showCoins = user?.gender === 'Man';
  const walletInr = Number(user?.coins ?? 0);
  const alertCount = Math.max(0, unread || 0);
  const showEarnChip = user?.gender === 'Woman';
  const earnings = todayEarningsInr;
  const [dndBusy, setDndBusy] = useState(false);
  const doNotDisturb = Boolean(
    user?.settings &&
      typeof user.settings === 'object' &&
      (user.settings as { doNotDisturb?: boolean }).doNotDisturb,
  );
  const earningsLabel =
    earnings >= 1000
      ? `₹${earnings.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
      : `₹${earnings.toLocaleString('en-IN', {
          minimumFractionDigits: earnings % 1 === 0 ? 0 : 2,
          maximumFractionDigits: 2,
        })}`;

  /** Open a tab from either a tab screen or a stack screen above Tabs. */
  const goTab = (screen: 'Home' | 'Recent' | 'Profile' | 'Earnings' | 'Chats') => {
    const names = (navigation.getState?.()?.routeNames || []) as string[];
    if (names.includes(screen)) {
      navigation.navigate(screen);
      return;
    }
    if (names.includes('Tabs')) {
      navigation.navigate('Tabs', { screen });
      return;
    }
    const parent = navigation.getParent?.();
    if (parent) {
      const parentNames = (parent.getState?.()?.routeNames || []) as string[];
      if (parentNames.includes(screen)) {
        parent.navigate(screen);
        return;
      }
      if (parentNames.includes('Tabs')) {
        parent.navigate('Tabs', { screen });
        return;
      }
    }
    navigation.navigate('Tabs', { screen });
  };

  const openNotifications = () => {
    const names = (navigation.getState?.()?.routeNames || []) as string[];
    if (names.includes('Alerts')) {
      navigation.navigate('Alerts');
      return;
    }
    const parent = navigation.getParent?.();
    if (parent) {
      parent.navigate('Alerts');
      return;
    }
    navigation.navigate('Alerts');
  };

  const turnOffDoNotDisturb = async () => {
    if (dndBusy || !user || !doNotDisturb) return;
    setDndBusy(true);
    const prevSettings =
      user.settings && typeof user.settings === 'object' ? { ...user.settings } : {};
    setUser({ ...user, settings: { ...prevSettings, doNotDisturb: false } });
    try {
      const res = await updateProfileSettings({
        settings: { ...prevSettings, doNotDisturb: false },
      });
      setUser(res.user);
    } catch {
      setUser({ ...user, settings: prevSettings });
    } finally {
      setDndBusy(false);
    }
  };

  return (
    <View style={[styles.bar, compact && styles.compactBar, { paddingTop: topInset + 6 }]}>
      <View style={styles.mainRow}>
      <Brand size="sm" style={styles.brand} onPress={() => goTab('Home')} />

      {showSearch ? (
        <Pressable style={styles.search} onPress={onSearchPress}>
          <Ionicons name="search" size={15} color={colors.muted} />
          <Text style={styles.searchText} numberOfLines={1}>
            Search members, cities, interests
          </Text>
        </Pressable>
      ) : (
        <View style={styles.spacer} />
      )}

      <View style={[styles.actions, compact && styles.compactActions]}>
        {showCoins ? (
          <Pressable
            style={styles.coinChip}
            onPress={() => navigation.navigate('TalkPay', { action: 'chat' })}
            accessibilityLabel={`Wallet balance ₹${walletInr.toFixed(2)}`}
          >
            <Ionicons name="wallet-outline" size={14} color={colors.accentBright} />
            <Text style={styles.coinText} numberOfLines={1} adjustsFontSizeToFit>₹{walletInr.toFixed(2)}</Text>
          </Pressable>
        ) : null}
        {showEarnChip ? (
          <Pressable
            style={styles.earnChip}
            onPress={() => goTab('Earnings')}
            accessibilityLabel={`Today's earnings ${earningsLabel}`}
          >
            <Ionicons name="leaf" size={13} color="#7ddeb0" />
            <View style={styles.earnCopy}>
              <Text style={styles.earnLabel}>Today</Text>
              <Text style={styles.earnValue} numberOfLines={1} adjustsFontSizeToFit>{earningsLabel}</Text>
            </View>
          </Pressable>
        ) : null}
        <Pressable
          style={styles.iconBtn}
          onPress={openNotifications}
          accessibilityRole="button"
          accessibilityLabel={
            alertCount > 0
              ? `Notifications, ${alertCount} unread`
              : 'Notifications'
          }
        >
          <Ionicons
            name={alertCount > 0 ? 'notifications' : 'notifications-outline'}
            size={19}
            color={alertCount > 0 ? colors.accentBright : colors.text}
          />
          {alertCount > 0 ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{alertCount > 99 ? '99+' : alertCount}</Text>
            </View>
          ) : null}
        </Pressable>
        <Pressable style={[styles.chip, compact && styles.compactChip]} onPress={() => goTab('Profile')}
          accessibilityRole="button" accessibilityLabel="My profile">
          <Image source={profileImageSource(photo, user?.gender)} style={styles.avatar} />
          {compact ? null : <Text style={styles.chipName} numberOfLines={1}>{name}</Text>}
        </Pressable>
      </View>
      </View>
      {doNotDisturb ? (
        <Pressable
          style={styles.dndBanner}
          onPress={() => void turnOffDoNotDisturb()}
          disabled={dndBusy}
          accessibilityRole="button"
          accessibilityLabel="Do Not Disturb mode. Tap to turn off."
        >
          <Ionicons name="moon" size={13} color="#fff" />
          <Text style={styles.dndText}>Do Not Disturb mode · tap to turn off</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingHorizontal: 12,
    paddingBottom: 8,
    backgroundColor: 'rgba(20,9,16,0.94)',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  compactBar: { paddingHorizontal: 8 },
  compactActions: { gap: 5 },
  compactChip: { paddingHorizontal: 3 },
  dndBanner: {
    marginTop: 8,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#dc2626',
  },
  dndText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '800',
  },
  brand: {
    flexShrink: 0,
  },
  spacer: { flex: 1, minWidth: 8 },
  search: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchText: {
    flex: 1,
    color: colors.softText,
    fontSize: 13,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  coinChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.accentSoft,
  },
  coinText: {
    color: colors.heading,
    fontWeight: '800',
    fontSize: 13,
    minWidth: 18,
    maxWidth: 78,
  },
  earnChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(125,222,176,0.45)',
    backgroundColor: 'rgba(22,53,40,0.85)',
  },
  earnCopy: {
    gap: 0,
  },
  earnLabel: {
    color: 'rgba(125,222,176,0.85)',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    lineHeight: 11,
  },
  earnValue: {
    color: '#7ddeb0',
    fontWeight: '800',
    fontSize: 13,
    lineHeight: 15,
    maxWidth: 78,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: colors.heading,
    fontSize: 9,
    fontWeight: '800',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 40,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    paddingLeft: 3,
    paddingRight: 10,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  avatarFallback: {
    backgroundColor: colors.plumSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    color: colors.plumMid,
    fontWeight: '800',
    fontSize: 13,
  },
  chipName: {
    color: colors.heading,
    fontWeight: '700',
    fontSize: 13,
    maxWidth: 72,
  },
});
