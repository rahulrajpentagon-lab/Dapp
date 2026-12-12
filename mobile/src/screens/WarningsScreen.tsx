import { appErrorMessage } from '../utils/appFailure';
import React, { useCallback, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { fetchWarnings, type MemberWarning } from '../api/profile';
import { AppTopBar } from '../components/AppTopBar';
import { EmptyState } from '../components/EmptyState';
import { Loading } from '../components/Loading';
import { colors, shared, spacing } from '../theme/styles';

export function WarningsScreen() {
  const [items, setItems] = useState<MemberWarning[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetchWarnings();
      setItems(res.warnings || []);
    } catch (e) {
      setError(appErrorMessage(e, 'Could not load warnings.'));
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

  if (loading && !items.length) return <Loading full label="Loading warnings…" />;

  return (
    <View style={shared.screen}>
      <AppTopBar />
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
        ListHeaderComponent={
          <View style={styles.head}>
            <Text style={shared.h2}>My Warnings</Text>
            <Text style={shared.muted}>View warnings from admins.</Text>
            {error ? <Text style={shared.fieldError}>{error}</Text> : null}
          </View>
        }
        ListEmptyComponent={
          <EmptyState title="No warnings" message="You are in good standing." />
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.body}>{item.body}</Text>
            {item.createdAt ? <Text style={styles.meta}>{item.createdAt}</Text> : null}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: spacing.lg, paddingBottom: 48, gap: 10 },
  head: { gap: 6, marginBottom: 8 },
  card: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.elev,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 6,
  },
  title: { color: colors.heading, fontWeight: '800', fontSize: 15 },
  body: { color: colors.text, fontSize: 14, lineHeight: 20 },
  meta: { color: colors.muted, fontSize: 12, marginTop: 4 },
});
