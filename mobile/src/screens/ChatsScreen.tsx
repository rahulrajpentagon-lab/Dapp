import { appErrorMessage } from '../utils/appFailure';
import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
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

type FilterKey = 'all' | 'unread' | 'online';

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'online', label: 'Online' },
];

export function ChatsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const tabClearance = useTabBarClearance();
  const [items, setItems] = useState<ConversationSummary[]>([]);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const lastLoadedAt = React.useRef(0);
  const loadingRequest = React.useRef(false);

  const load = useCallback(async () => {
    if (loadingRequest.current) return;
    loadingRequest.current = true;
    setError('');
    try {
      const res = await fetchChats();
      setItems(res.conversations);
      lastLoadedAt.current = Date.now();
    } catch (e) {
      setError(appErrorMessage(e, 'Could not load chats.'));
    } finally {
      loadingRequest.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const stale = Date.now() - lastLoadedAt.current > 20_000;
      if (!lastLoadedAt.current || stale) void load();
      const poll = setInterval(() => {
        void load();
      }, 25000);
      return () => clearInterval(poll);
    }, [load]),
  );

  const filtered = useMemo(() => {
    if (filter === 'unread') return items.filter((item) => item.unread > 0);
    if (filter === 'online') return items.filter((item) => !!item.profile?.online);
    return items;
  }, [filter, items]);

  return (
    <View style={shared.screen}>
      <AppTopBar />
      <View style={styles.header}>
        <Text style={styles.title}>Chats</Text>
        {error ? <Text style={shared.fieldError}>{error}</Text> : null}
        <View style={styles.filters}>
          {FILTERS.map((chip) => {
            const on = filter === chip.key;
            return (
              <Pressable
                key={chip.key}
                onPress={() => setFilter(chip.key)}
                style={[styles.filterChip, on && styles.filterChipOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.filterText, on && styles.filterTextOn]}>{chip.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={[styles.list, { paddingBottom: tabClearance }]}
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={colors.accent}
          />
        }
        ListEmptyComponent={
          loading ? (
            <Loading label="Loading chats…" />
          ) : (
            <EmptyState
              title={filter === 'unread' ? 'No unread chats' : filter === 'online' ? 'No one online' : 'No conversations yet'}
              message={
                filter === 'all'
                  ? 'Start a chat from Discover or a profile.'
                  : 'Try another filter or pull to refresh.'
              }
            />
          )
        }
        renderItem={({ item }) => (
          <ChatConversationRow
            item={item}
            onPress={() =>
              navigation.navigate('ChatThread', {
                id: item.id,
                name: item.profile.name,
                profileId: item.profile.id,
              })
            }
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({

  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: 4,
  },
  title: {
    color: colors.heading,
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'transparent',
  },
  filterChipOn: {
    borderColor: 'transparent',
    backgroundColor: colors.accentBright,
  },
  filterText: {
    color: colors.heading,
    fontSize: 13,
    fontWeight: '600',
  },
  filterTextOn: {
    color: '#fff',
    fontWeight: '600',
  },
  list: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  sep: {
    height: 10,
  },
});
