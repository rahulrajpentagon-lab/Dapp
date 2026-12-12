import { appErrorMessage } from '../utils/appFailure';
import React, { useCallback, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fetchChats } from '../api/chat';
import { AppTopBar } from '../components/AppTopBar';
import { ChatConversationRow } from '../components/ChatConversationRow';
import { EmptyState } from '../components/EmptyState';
import { Loading } from '../components/Loading';
import type { AppStackParamList } from '../navigation/types';
import type { ConversationSummary } from '../types';
import { useTabBarClearance } from '../hooks/useTabBarClearance';
import { colors, shared, spacing } from '../theme/styles';

/** Footer “Recent” — recent chat history (not alerts). */
export function RecentScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const tabClearance = useTabBarClearance();
  const [items, setItems] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const lastLoadedAt = React.useRef(0);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetchChats();
      setItems(res.conversations || []);
      lastLoadedAt.current = Date.now();
    } catch (e) {
      setError(appErrorMessage(e, 'Could not load recent history.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const stale = Date.now() - lastLoadedAt.current > 30_000;
      if (!lastLoadedAt.current || stale) void load();
    }, [load]),
  );

  return (
    <View style={shared.screen}>
      <AppTopBar />
      <View style={styles.header}>
        <Text style={styles.h2}>Recent</Text>
        {error ? <Text style={shared.fieldError}>{error}</Text> : null}
      </View>
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={[styles.list, { paddingBottom: tabClearance }]}
        ItemSeparatorComponent={() => <View style={styles.sep} />}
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
          loading ? (
            <Loading label="Loading recent chats…" />
          ) : (
            <EmptyState
              title="No recent chats"
              message="Conversations you open will appear here."
            />
          )
        }
        renderItem={({ item }) => {
          const profile = item.profile;
          return (
            <View style={styles.recentRow}>
              <View style={styles.conversation}>
                <ChatConversationRow
                  item={item}
                  onPress={() => navigation.navigate('ChatThread', {
                    id: item.id,
                    name: profile?.name || 'Member',
                    profileId: profile?.id,
                  })}
                />
              </View>
              {profile?.id ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`View ${profile.name || 'member'}'s profile`}
                  onPress={() => navigation.navigate('ProfileDetail', { id: profile.id, preview: profile })}
                  style={({ pressed }) => [styles.profileButton, pressed && styles.profileButtonPressed]}
                >
                  <Ionicons name="person-outline" size={18} color={colors.heading} />
                </Pressable>
              ) : null}
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: 2,
  },
  h2: {
    color: colors.heading,
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  list: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  sep: {
    height: 10,
  },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  conversation: { flex: 1, minWidth: 0 },
  profileButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.elev },
  profileButtonPressed: { opacity: 0.64 },
});
