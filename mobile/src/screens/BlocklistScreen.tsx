import { appErrorMessage } from '../utils/appFailure';
import React, { useCallback, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { fetchBlocklist, unblockMember, type BlockedMember } from '../api/profile';
import { AppTopBar } from '../components/AppTopBar';
import { EmptyState } from '../components/EmptyState';
import { Loading } from '../components/Loading';
import { colors, shared, spacing } from '../theme/styles';
import { profileImageSource } from '../utils/profilePhotos';

export function BlocklistScreen() {
  const [items, setItems] = useState<BlockedMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetchBlocklist();
      setItems(res.blocks || []);
    } catch (e) {
      setError(appErrorMessage(e, 'Could not load blocklist.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load();
    }, [load]),
  );

  const onUnblock = async (id: number) => {
    setBusyId(id);
    try {
      await unblockMember(id);
      setItems((prev) => prev.filter((x) => x.id !== id));
    } catch (e) {
      setError(appErrorMessage(e, 'Could not unblock.'));
    } finally {
      setBusyId(null);
    }
  };

  if (loading && !items.length) return <Loading full label="Loading blocklist…" />;

  return (
    <View style={shared.screen}>
      <AppTopBar />
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
        ListHeaderComponent={
          <View style={styles.head}>
            <Text style={shared.h2}>My Blocklist</Text>
            <Text style={shared.muted}>See and unblock people.</Text>
            {error ? <Text style={shared.fieldError}>{error}</Text> : null}
          </View>
        }
        ListEmptyComponent={
          <EmptyState title="No blocked people" message="Blocked profiles will appear here." />
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Image source={profileImageSource(item.photo, item.gender)} style={styles.avatar} />
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.meta}>
                {[item.gender, item.city].filter(Boolean).join(' · ') || 'Member'}
              </Text>
            </View>
            <Pressable
              style={styles.unblock}
              disabled={busyId === item.id}
              onPress={() => void onUnblock(item.id)}
            >
              <Text style={styles.unblockText}>{busyId === item.id ? '…' : 'Unblock'}</Text>
            </Pressable>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: spacing.lg, paddingBottom: 48, gap: 10 },
  head: { gap: 6, marginBottom: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.elev,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  fallback: { backgroundColor: colors.plumMid, alignItems: 'center', justifyContent: 'center' },
  initial: { color: '#fff', fontWeight: '800' },
  name: { color: colors.heading, fontWeight: '700', fontSize: 15 },
  meta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  unblock: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255,75,145,0.14)',
  },
  unblockText: { color: colors.accentText, fontWeight: '700', fontSize: 12 },
});
