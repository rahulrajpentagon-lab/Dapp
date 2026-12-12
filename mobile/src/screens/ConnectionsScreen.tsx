import { appErrorMessage } from '../utils/appFailure';
import React, { useCallback, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fetchLikedProfiles, fetchSentLikedProfiles } from '../api/connections';
import { EmptyState } from '../components/EmptyState';
import { Loading } from '../components/Loading';
import type { AppStackParamList } from '../navigation/types';
import type { ProfileCard } from '../types';
import { profileImageSource } from '../utils/profilePhotos';
import { colors, radius, shared, spacing } from '../theme/styles';

type ViewTab = 'sent' | 'received';

export function ConnectionsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const [tab, setTab] = useState<ViewTab>('sent');
  const [sent, setSent] = useState<ProfileCard[]>([]);
  const [received, setReceived] = useState<ProfileCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [sentResult, receivedResult] = await Promise.all([
        fetchSentLikedProfiles(),
        fetchLikedProfiles(),
      ]);
      setSent(sentResult.profiles || []);
      setReceived(receivedResult.profiles || []);
    } catch (e) {
      setError(appErrorMessage(e, 'Could not load likes.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const profiles = tab === 'sent' ? sent : received;
  if (loading && !sent.length && !received.length) return <Loading full label="Loading likes…" />;

  return (
    <View style={shared.screen}>
      <View style={styles.tabs}>
        <TabButton label="I liked" count={sent.length} active={tab === 'sent'} onPress={() => setTab('sent')} />
        <TabButton label="Liked me" count={received.length} active={tab === 'received'} onPress={() => setTab('received')} />
      </View>
      {error ? <Text style={[shared.fieldError, styles.error]}>{error}</Text> : null}
      <FlatList
        data={profiles}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={[styles.list, profiles.length === 0 && styles.emptyList]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={colors.accent} />}
        ListEmptyComponent={
          <EmptyState
            title={tab === 'sent' ? 'No liked members yet' : 'No likes received yet'}
            message={tab === 'sent' ? 'Tap the heart on a profile to find it here.' : 'When someone likes your profile, they’ll appear here.'}
          />
        }
        renderItem={({ item }) => (
          <Pressable
            style={({ pressed }) => [styles.member, pressed && styles.pressed]}
            onPress={() => navigation.navigate('ProfileDetail', {
              id: item.id, name: item.name, photo: item.photos?.[0], age: item.age, city: item.city,
              preview: item,
            })}
            accessibilityRole="button"
            accessibilityLabel={`View ${item.name}'s profile`}
          >
            <Image source={profileImageSource(item.photos?.[0], item.gender)} style={styles.avatar} />
            <View style={styles.copy}>
              <Text style={styles.name} numberOfLines={1}>
                {item.name}{item.age != null ? `, ${item.age}` : ''}
              </Text>
              <Text style={styles.location} numberOfLines={1}>{item.city || 'Ixoya member'}</Text>
              {item.online ? <Text style={styles.online}>● Online now</Text> : null}
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted} />
          </Pressable>
        )}
      />
    </View>
  );
}

function TabButton({ label, count, active, onPress }: { label: string; count: number; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.tab, active && styles.activeTab]} accessibilityRole="tab" accessibilityState={{ selected: active }}>
      <Text style={[styles.tabText, active && styles.activeTabText]}>{label}</Text>
      <Text style={[styles.count, active && styles.activeTabText]}>{count}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 8, padding: spacing.lg, paddingBottom: spacing.sm },
  tab: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: radius.pill, backgroundColor: colors.elev, borderWidth: 1, borderColor: colors.border },
  activeTab: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabText: { color: colors.muted, fontWeight: '700', fontSize: 14 },
  count: { color: colors.muted, fontSize: 12, fontWeight: '800' },
  activeTabText: { color: '#fff' },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, gap: 10 },
  emptyList: { flexGrow: 1, justifyContent: 'center' },
  error: { marginHorizontal: spacing.lg, marginBottom: spacing.sm },
  member: { minHeight: 82, padding: 10, gap: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.elev, borderRadius: 18, borderWidth: 1, borderColor: colors.border },
  pressed: { opacity: 0.86 },
  avatar: { width: 60, height: 60, borderRadius: 18, backgroundColor: colors.soft },
  copy: { flex: 1, gap: 3 },
  name: { color: colors.heading, fontSize: 16, fontWeight: '800' },
  location: { color: colors.muted, fontSize: 13 },
  online: { color: '#24e28a', fontSize: 12, fontWeight: '700' },
});
