import { appErrorMessage } from '../utils/appFailure';
import React, { useCallback, useState } from 'react';
import {
  FlatList,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AdminMember,
  AdminStats,
  fetchAdminStats,
  fetchAdminUsers,
} from '../api/admin';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { Loading } from '../components/Loading';
import { useAdmin } from '../context/AdminContext';
import { goToAdminLoginUrl } from '../navigation/adminPath';
import type { AdminStackParamList } from '../navigation/types';
import { colors, shared, spacing } from '../theme/styles';
import { profileImageSource } from '../utils/profilePhotos';

export function AdminMembersScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AdminStackParamList>>();
  const { email, isSuperAdmin, logout } = useAdmin();
  const [users, setUsers] = useState<AdminMember[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (search = q) => {
    setError('');
    try {
      const [s, list] = await Promise.all([
        fetchAdminStats(),
        fetchAdminUsers({ q: search.trim() || undefined }),
      ]);
      setStats(s);
      setUsers(list.users);
    } catch (e) {
      setError(appErrorMessage(e, 'Could not load members.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [q]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load();
    }, [load]),
  );

  if (loading && !users.length) {
    return <Loading full label="Loading members…" />;
  }

  return (
    <View style={shared.screen}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>Ixoya Admin</Text>
            <Text style={styles.title}>Members</Text>
            <Text style={styles.sub}>{email || 'Staff'} · mydate_db</Text>
          </View>
          <View style={{ gap: 8 }}>
            {isSuperAdmin ? (
              <Button title="Admin accounts" variant="soft" onPress={() => navigation.navigate('AdminAccounts')} />
            ) : null}
            <Button
              title="Wallet rates"
              variant="soft"
              onPress={() => navigation.navigate('AdminCoinSettings')}
            />
            <Button
              title="Log out"
              variant="ghost"
              onPress={() => {
                void (async () => {
                  await logout();
                  if (Platform.OS === 'web') {
                    goToAdminLoginUrl();
                  }
                })();
              }}
            />
          </View>
        </View>

        {stats ? (
          <View style={styles.metrics}>
            <Metric label="Members" value={stats.members} />
            <Metric label="Online" value={stats.online ?? 0} />
            <Metric label="Blocked" value={stats.blocked ?? stats.suspended} />
            <Metric label="Earning" value={stats.earning} />
          </View>
        ) : null}

        <View style={styles.search}>
          <Ionicons name="search" size={16} color={colors.muted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search name, email, city…"
            placeholderTextColor={colors.softText}
            value={q}
            onChangeText={setQ}
            onSubmitEditing={() => {
              setLoading(true);
              void load(q);
            }}
            returnKeyType="search"
          />
          <Pressable
            onPress={() => {
              setLoading(true);
              void load(q);
            }}
          >
            <Text style={styles.searchGo}>Go</Text>
          </Pressable>
        </View>
      </View>

      {error ? <Text style={[shared.fieldError, styles.err]}>{error}</Text> : null}

      <FlatList
        data={users}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
            tintColor={colors.accent}
          />
        }
        ListEmptyComponent={
          <EmptyState title="No members" message="No registered users match this search." />
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() => navigation.navigate('AdminMemberDetail', { id: String(item.id) })}
          >
            <Image source={profileImageSource(item.photo, item.gender)} style={styles.avatar} />
            <View style={styles.copy}>
              <Text style={styles.name} numberOfLines={1}>
                {item.name}
                {item.age != null ? `, ${item.age}` : ''}
              </Text>
              <Text style={styles.email} numberOfLines={1}>
                {item.email}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {[item.city, item.gender, item.status].filter(Boolean).join(' · ')}
              </Text>
              <View style={styles.badges}>
                {item.online ? <Badge text="Online" accent /> : null}
                <Badge text={String(item.verified || '—')} />
                {item.blocked || String(item.status).toLowerCase() === 'suspended' ? (
                  <Badge text="Blocked" />
                ) : null}
                {item.earning ? <Badge text="Earning" accent /> : null}
                {item.registrationComplete === false ? <Badge text="Incomplete" /> : null}
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        )}
      />
    </View>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

function Badge({ text, accent }: { text: string; accent?: boolean }) {
  return (
    <View style={[styles.badge, accent && styles.badgeAccent]}>
      <Text style={[styles.badgeText, accent && styles.badgeTextAccent]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 12,
  },
  headerTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  eyebrow: {
    color: colors.plum,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  title: { color: colors.heading, fontSize: 20, fontWeight: '600', letterSpacing: -0.2 },
  sub: { color: colors.muted, fontSize: 12.5, marginTop: 2 },
  metrics: { flexDirection: 'row', gap: 8 },
  metric: {
    flex: 1,
    backgroundColor: colors.elev,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 10,
    alignItems: 'center',
  },
  metricValue: { color: colors.heading, fontWeight: '800', fontSize: 16 },
  metricLabel: { color: colors.muted, fontSize: 10, fontWeight: '700', marginTop: 2 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.elev,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 14, paddingVertical: 8 },
  searchGo: { color: colors.plumMid, fontWeight: '800', fontSize: 13 },
  err: { marginHorizontal: spacing.lg, marginTop: 8 },
  list: { padding: spacing.lg, paddingBottom: 40, gap: 10 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.elev,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
  },
  avatar: { width: 56, height: 56, borderRadius: 16 },
  avatarFallback: {
    backgroundColor: colors.plumSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { color: colors.plumMid, fontWeight: '800', fontSize: 18 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: colors.heading, fontWeight: '800', fontSize: 15.5 },
  email: { color: colors.muted, fontSize: 12.5 },
  meta: { color: colors.softText, fontSize: 12 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.plumSoft,
  },
  badgeAccent: { backgroundColor: colors.accentSoft },
  badgeText: { color: colors.accentText, fontSize: 11, fontWeight: '700' },
  badgeTextAccent: { color: colors.accentBright },
});
