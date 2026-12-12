import React, { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { fetchReferralDashboard, type ReferralDashboard } from '../api/referrals';
import { Loading } from '../components/Loading';
import { Surface } from '../components/Surface';
import { appErrorMessage } from '../utils/appFailure';
import { colors, radius, shared, spacing } from '../theme/styles';

export function ReferralDashboardScreen() {
  const [data, setData] = useState<ReferralDashboard | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await fetchReferralDashboard());
    } catch (e) {
      setError(appErrorMessage(e, 'Could not load referrals.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load();
    }, [load]),
  );

  if (loading && !data) {
    return <Loading full label="Loading referrals…" />;
  }

  if (!data) {
    return (
      <View style={[shared.screenPad, shared.center]}>
        <Text style={shared.muted}>{error || 'Unavailable'}</Text>
        <Pressable onPress={() => { setLoading(true); void load(); }} style={{ marginTop: 12 }}>
          <Text style={{ color: colors.plumMid, fontWeight: '600' }}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView
      style={shared.screen}
      contentContainerStyle={styles.pad}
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
    >
      <Surface style={styles.card}>
        <Text style={styles.title}>My Referrals</Text>
        <Text style={styles.message}>{data.message}</Text>
        <Text style={styles.rule}>
          Earn ₹{data.rewardAmountInr ?? 20} when a referred woman earns ₹{data.requiredEarningsInr ?? 200} (one-time).
        </Text>
        <View style={styles.stats}>
          <Stat label="Total" value={String(data.stats.total)} />
          <Stat label="Pending" value={String(data.stats.pending)} />
          <Stat label="Successful" value={String(data.stats.successful)} />
          <Stat label="Earned" value={`₹${data.stats.totalEarningsInr}`} />
        </View>
        <Pressable
          style={styles.shareBtn}
          onPress={() => {
            void Share.share({
              message: `Join Ixoya with my code ${data.code}. ${data.link || ''}`.trim(),
            });
          }}
        >
          <Text style={styles.shareText}>Share invite link</Text>
        </Pressable>
      </Surface>
      {data.referrals.map((row) => (
        <Surface key={row.id} style={styles.row}>
          <Text style={styles.rowTitle}>{row.status.replaceAll('_', ' ')}</Text>
          <View style={styles.barTrack}>
            <View style={[styles.barFill, { width: `${Math.max(4, row.progressPct)}%` }]} />
          </View>
          <Text style={styles.rowSub}>
            Progress {row.progressPct}% · Reward ₹{row.rewardAmountInr}
            {row.rewardTransactionRef ? ` · ${row.rewardTransactionRef}` : ''}
          </Text>
        </Surface>
      ))}
      {error ? <Text style={shared.fieldError}>{error}</Text> : null}
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { padding: spacing.lg, gap: 12, paddingBottom: 48 },
  card: { gap: 12 },
  title: { color: colors.heading, fontSize: 20, fontWeight: '600' },
  message: { color: colors.muted, lineHeight: 20 },
  rule: { color: colors.muted, lineHeight: 18, fontSize: 13 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: {
    minWidth: '45%',
    flexGrow: 1,
    backgroundColor: '#2a1220',
    borderRadius: radius.lg,
    padding: 12,
  },
  statValue: { color: colors.heading, fontWeight: '800', fontSize: 18 },
  statLabel: { color: colors.muted, marginTop: 2 },
  shareBtn: {
    minHeight: 46,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentBright,
  },
  shareText: { color: '#2a0a14', fontWeight: '800' },
  row: { gap: 8 },
  rowTitle: { color: colors.heading, fontWeight: '700', textTransform: 'capitalize' },
  barTrack: { height: 8, borderRadius: 99, backgroundColor: '#3a1a28', overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: '#fb7185' },
  rowSub: { color: colors.muted, fontSize: 12 },
});
