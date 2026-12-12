import { appErrorMessage } from '../utils/appFailure';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  cancelWithdraw,
  fetchDayActivity,
  fetchEarnings,
  fetchWithdrawalHistory,
  requestWithdraw,
  submitWithdrawalVerification,
  type EarningsActivity,
  type EarningsDay,
  type EarningsSummary,
  type WithdrawalChallenge,
  type WithdrawalFilter,
  type WithdrawalRow,
} from '../api/earnings';
import { AppTopBar } from '../components/AppTopBar';
import { Button } from '../components/Button';
import { Loading } from '../components/Loading';
import { PayoutVerification } from '../components/PayoutVerification';
import { useAppStats } from '../context/AppStatsContext';
import { useTabBarClearance } from '../hooks/useTabBarClearance';
import type { AppStackParamList } from '../navigation/types';
import { colors, shared, spacing } from '../theme/styles';

function inr(n: number) {
  const v = Number(n) || 0;
  return `₹${v.toLocaleString('en-IN', {
    minimumFractionDigits: v % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function inrRate(n: number) {
  const v = Number.isFinite(n) ? n : 0;
  return `₹${v.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })}`;
}

function statusMeta(status: string): { label: string; color: string; bg: string } {
  switch (status) {
    case 'paid':
      return { label: 'Transferred', color: '#7ddeb0', bg: 'rgba(22,53,40,0.85)' };
    case 'pending':
      return { label: 'Pending review', color: '#ffd27a', bg: 'rgba(58,42,20,0.85)' };
    case 'approved':
      return { label: 'Approved', color: '#9fe7c5', bg: 'rgba(22,53,40,0.7)' };
    case 'processing':
      return { label: 'Processing', color: '#ffd27a', bg: 'rgba(56,42,20,0.85)' };
    case 'rejected':
      return { label: 'Rejected', color: '#ffb3c0', bg: 'rgba(74,28,40,0.85)' };
    case 'cancelled':
      return { label: 'Cancelled', color: colors.muted, bg: colors.soft };
    default:
      return { label: status, color: colors.muted, bg: colors.soft };
  }
}

export function EarningsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const tabClearance = useTabBarClearance();
  const { refreshStats, todayEarningsInr: liveTodayEarnings } = useAppStats();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [canWithdrawApi, setCanWithdrawApi] = useState(false);
  const [period, setPeriod] = useState<'day' | 'week' | 'month' | 'all'>('day');
  const [earnings, setEarnings] = useState<EarningsSummary | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRow[]>([]);
  const [days, setDays] = useState<EarningsDay[]>([]);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [withdrawFilter, setWithdrawFilter] = useState<WithdrawalFilter>('all');
  const [historyCursor, setHistoryCursor] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyRevision, setHistoryRevision] = useState(0);
  const historyRequest = useRef(0);
  const historyLoadingRef = useRef(false);
  const [dayItems, setDayItems] = useState<EarningsActivity[]>([]);
  const [dayCursor, setDayCursor] = useState<string | null>(null);
  const [dayLoading, setDayLoading] = useState(false);
  const [dayError, setDayError] = useState('');
  const dayRequest = useRef(0);
  const dayLoadingRef = useRef(false);
  const [payoutPending, setPayoutPending] = useState(false);
  const [payoutVerified, setPayoutVerified] = useState(false);
  const [bankVerificationStatus, setBankVerificationStatus] = useState('unverified');
  const [bankVerificationRemarks, setBankVerificationRemarks] = useState<string | null>(null);
  const [videoVerificationEnabled, setVideoVerificationEnabled] = useState(true);
  const [verificationPending, setVerificationPending] = useState(false);
  const [reverificationRequired, setReverificationRequired] = useState(false);
  const [hasBank, setHasBank] = useState(false);
  const [showMinimum, setShowMinimum] = useState(false);
  const [showVerification, setShowVerification] = useState(false);
  const [uploadingVerification, setUploadingVerification] = useState(false);
  const [section, setSection] = useState<'activity' | 'totals' | 'payouts'>('activity');
  const [showTransactions, setShowTransactions] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetchEarnings();
      setEarnings(res.earnings);
      setHistoryRevision(value => value + 1);
      const nextDays = res.days || [];
      setDays(nextDays);
      setSelectedDate((current) => {
        if (current && nextDays.some((day) => day.date === current)) return current;
        return null;
      });
      const bankOk =
        typeof res.hasBank === 'boolean'
          ? res.hasBank
          : !!String(res.earnings?.bank?.legalName || '').trim() &&
            !!String(res.earnings?.bank?.bankName || '').trim();
      setHasBank(bankOk);
      setPayoutPending(res.payoutPending ?? Number(res.earnings.pendingWithdrawInr) > 0);
      setPayoutVerified(Boolean(res.payoutVerified));
      setBankVerificationStatus(String(res.bankVerificationStatus || 'unverified').toLowerCase());
      setBankVerificationRemarks(res.bankVerificationRemarks ?? null);
      setVideoVerificationEnabled(res.payoutVideoVerificationEnabled !== false);
      setVerificationPending(Boolean(res.payoutVerificationPending));
      setReverificationRequired(Boolean(res.payoutReverificationRequired));
      setCanWithdrawApi(Boolean(res.canWithdraw));
      void refreshStats();
      return { ...res, hasBank: bankOk };
    } catch (e) {
      setError(appErrorMessage(e, 'Could not load earnings.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [refreshStats]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load();
    }, [load]),
  );

  const selectedDay = useMemo(
    () => days.find((day) => day.date === selectedDate) ?? days.find((day) => day.label === 'Today'),
    [days, selectedDate],
  );

  const loadHistory = useCallback(async (cursor?: string) => {
    if (historyLoadingRef.current) return;
    const requestId = ++historyRequest.current;
    historyLoadingRef.current = true;
    setHistoryLoading(true);
    setHistoryError('');
    if (!cursor) {
      setWithdrawals([]);
      setHistoryCursor(null);
    }
    try {
      const page = await fetchWithdrawalHistory(withdrawFilter, cursor);
      if (historyRequest.current !== requestId) return;
      setWithdrawals(current => cursor ? [...current, ...page.withdrawals] : page.withdrawals);
      setHistoryCursor(page.nextCursor);
    } catch (e) {
      if (historyRequest.current === requestId) {
        setHistoryError(appErrorMessage(e, 'Could not load payout history.'));
      }
    } finally {
      if (historyRequest.current === requestId) {
        historyLoadingRef.current = false;
        setHistoryLoading(false);
      }
    }
  }, [withdrawFilter]);

  useEffect(() => {
    if (section !== 'payouts') return;
    void loadHistory();
    return () => { historyRequest.current += 1; historyLoadingRef.current = false; };
  }, [section, loadHistory, historyRevision]);

  const isToday = period === 'day' && (!selectedDay || selectedDay.label === 'Today');
  const todayFromLedger = earnings?.todayEarningsInr ?? days.find((day) => day.label === 'Today')?.total ?? 0;
  const today = liveTodayEarnings > 0 ? liveTodayEarnings : todayFromLedger;
  const minWithdraw = earnings?.minWithdrawInr ?? 100;
  const available = earnings?.availableInr ?? 0;
  const heldToday = earnings?.heldTodayInr ?? todayFromLedger;
  const selectedDayKey = selectedDay?.date ?? null;
  const bankVerified = bankVerificationStatus === 'verified';

  useEffect(() => {
    if (!earnings || liveTodayEarnings <= 0) return;
    if (Math.abs(liveTodayEarnings - (earnings.todayEarningsInr ?? 0)) < 0.009) return;
    setEarnings((current) => (current ? { ...current, todayEarningsInr: liveTodayEarnings } : current));
  }, [liveTodayEarnings, earnings]);

  const periodTotals = useMemo(() => {
    const todayIst = days.find((day) => day.label === 'Today')?.date;
    if (!todayIst || period === 'day') {
      return {
        chat: selectedDay?.chat ?? 0,
        audio: selectedDay?.audio ?? 0,
        video: selectedDay?.video ?? 0,
        referral: selectedDay?.referral ?? 0,
        total: selectedDay?.total ?? todayFromLedger,
        label: selectedDay?.label ?? 'Today',
      };
    }
    const end = new Date(`${todayIst}T12:00:00`);
    const start = new Date(end);
    if (period === 'week') start.setDate(start.getDate() - 6);
    if (period === 'month') start.setDate(1);
    const inRange = period === 'all'
      ? days
      : days.filter((day) => {
          const d = new Date(`${day.date}T12:00:00`);
          return d >= start && d <= end;
        });
    return {
      chat: inRange.reduce((sum, day) => sum + (day.chat || 0), 0),
      audio: inRange.reduce((sum, day) => sum + (day.audio || 0), 0),
      video: inRange.reduce((sum, day) => sum + (day.video || 0), 0),
      referral: inRange.reduce((sum, day) => sum + (day.referral || 0), 0),
      total: inRange.reduce((sum, day) => sum + (day.total || 0), 0),
      label: period === 'week' ? 'This week' : period === 'month' ? 'This month' : 'All time',
    };
  }, [days, period, selectedDay, todayFromLedger]);

  const loadDayActivity = useCallback(async (cursor?: string) => {
    if (!selectedDayKey || dayLoadingRef.current) return;
    const requestId = ++dayRequest.current;
    dayLoadingRef.current = true;
    setDayLoading(true);
    setDayError('');
    if (!cursor) {
      setDayItems([]);
      setDayCursor(null);
    }
    try {
      const page = await fetchDayActivity(selectedDayKey, cursor);
      if (dayRequest.current !== requestId) return;
      setDayItems((current) => (cursor ? [...current, ...page.items] : page.items));
      setDayCursor(page.nextCursor);
    } catch (e) {
      if (dayRequest.current === requestId) {
        setDayError(appErrorMessage(e, 'Could not load transactions.'));
      }
    } finally {
      if (dayRequest.current === requestId) {
        dayLoadingRef.current = false;
        setDayLoading(false);
      }
    }
  }, [selectedDayKey]);

  useEffect(() => {
    if (section !== 'activity' || !showTransactions || !selectedDayKey) return;
    void loadDayActivity();
    return () => { dayRequest.current += 1; dayLoadingRef.current = false; };
  }, [section, showTransactions, selectedDayKey, loadDayActivity, historyRevision]);
  const bankStatusLabel = !hasBank
    ? 'Not Added'
    : bankVerificationStatus === 'verified'
      ? 'Verified'
      : bankVerificationStatus === 'pending'
        ? 'Pending Verification'
        : bankVerificationStatus === 'invalid'
          ? 'Rejected'
          : 'Update Required';
  const bankStatusColor =
    bankVerificationStatus === 'verified' ? '#1B7A4B'
      : bankVerificationStatus === 'pending' ? '#C47A12'
        : bankVerificationStatus === 'invalid' ? '#B42318'
          : '#6B7280';
  const verificationStatus = !videoVerificationEnabled ? '' : uploadingVerification ? 'Uploading verification…'
    : verificationPending ? 'Verification in progress'
    : payoutVerified ? 'Verified' : reverificationRequired ? 'Verification required' : '';
  const showPayoutStatus = hasBank && (uploadingVerification || verificationPending || payoutPending);
  const previewTransactions = useMemo(
    () => selectedDay?.items.filter((item) => item.amount > 0) ?? [],
    [selectedDay],
  );
  const transactions = showTransactions && dayItems.length ? dayItems : previewTransactions;
  const canLoadMoreDay = Boolean(dayCursor) || Boolean(selectedDay?.hasMoreItems && showTransactions && !dayItems.length);
  const summary = [
    { label: 'All-time earned', value: earnings?.totalEarningsInr ?? 0 },
    { label: 'Paid out', value: earnings?.transferredInr ?? 0 },
    { label: 'Pending', value: earnings?.pendingWithdrawInr ?? 0 },
  ];

  const editBank = () => navigation.navigate('EditProfile', { initialStep: 'earn' });
  const uploadVerification = async (challenge: WithdrawalChallenge, uri: string) => {
    setUploadingVerification(true);
    setShowVerification(false);
    setError('');
    try {
      await submitWithdrawalVerification(challenge, uri);
      setPayoutPending(true);
      setVerificationPending(true);
      await load();
    } catch (cause) {
      setError(appErrorMessage(cause, 'Could not submit the video.'));
    } finally {
      setUploadingVerification(false);
    }
  };

  const openPayout = async () => {
    setBusy(true);
    const current = await load();
    setBusy(false);
    if (!current || current.payoutPending) return;
    if (!current.hasBank) {
      editBank();
      return;
    }
    const bankStatus = String(current.bankVerificationStatus || 'unverified').toLowerCase();
    if (bankStatus !== 'verified') {
      setError(
        bankStatus === 'pending'
          ? 'Your bank account is pending verification. Withdrawals unlock after admin approval.'
          : bankStatus === 'invalid'
            ? 'Your bank details were rejected. Update them before withdrawing.'
            : 'Verify your bank account before withdrawing.',
      );
      if (bankStatus === 'invalid' || bankStatus === 'unverified') editBank();
      return;
    }
    setError('');
    const currentAvailable = current.earnings.availableInr;
    if (currentAvailable < current.earnings.minWithdrawInr) {
      setShowMinimum(true);
      return;
    }
    if (current.canWithdraw === false && current.payoutVideoVerificationEnabled !== false && !current.payoutVerified) {
      setShowVerification(true);
      return;
    }
    if (current.payoutVideoVerificationEnabled === false || current.payoutVerified) {
      Alert.alert('Cash Withdrawal', `Withdraw ${inr(currentAvailable)} to your bank account?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Withdraw', onPress: () => {
          setBusy(true);
          void requestWithdraw(currentAvailable).then(load).catch(error => {
            setError(appErrorMessage(error, 'Could not request a withdrawal.'));
          }).finally(() => setBusy(false));
        } },
      ]);
      return;
    }
    setShowVerification(true);
  };

  const onCancel = (row: WithdrawalRow) => {
    const run = async () => {
      setBusy(true);
      setError('');
      try {
        await cancelWithdraw(row.id);
        await load();
      } catch (e) {
        setError(appErrorMessage(e, 'Could not cancel request.'));
      } finally {
        setBusy(false);
      }
    };
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm('Cancel this withdrawal request?')) {
        void run();
      }
      return;
    }
    Alert.alert('Cancel request', 'Cancel this pending withdrawal?', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Cancel request', style: 'destructive', onPress: () => void run() },
    ]);
  };

  if (loading && !earnings) {
    return (
      <View style={shared.screen}>
        <AppTopBar />
        <Loading full label="Loading earnings…" />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={shared.screen}
      behavior="padding"
      keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
    >
      <AppTopBar />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: tabClearance + 80 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        scrollEventThrottle={200}
        onScroll={({ nativeEvent }) => {
          const nearEnd =
            nativeEvent.layoutMeasurement.height + nativeEvent.contentOffset.y
            >= nativeEvent.contentSize.height - 140;
          if (!nearEnd) return;
          if (section === 'payouts' && historyCursor && !historyLoadingRef.current) {
            void loadHistory(historyCursor);
          }
          if (section === 'activity' && showTransactions && dayCursor && !dayLoadingRef.current) {
            void loadDayActivity(dayCursor);
          }
        }}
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
        <View style={styles.hero}>
          <View style={styles.heroTop}>
            <View style={styles.heroBalance}>
              <Text style={styles.heroKicker}>Today's earnings</Text>
              <Text style={styles.heroValue}>{inr(today)}</Text>
            </View>
            {showPayoutStatus ? (
              <Text accessibilityLiveRegion="polite" style={[shared.help, { flex: 1 }]}>
                {verificationStatus || 'Payout in progress'}
              </Text>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: !earnings || busy }}
                disabled={!earnings || busy}
                onPress={openPayout}
                style={[styles.withdrawBtn, (!earnings || busy) && styles.withdrawBtnDisabled]}
              >
                <Ionicons name="arrow-down-circle" size={17} color="#041812" />
                <Text style={styles.withdrawBtnText}>Cash Withdrawal</Text>
              </Pressable>
            )}
          </View>
          <View style={styles.heroAvailable}>
            <Text style={styles.heroSub}>Available to withdraw</Text>
            <Text style={styles.heroAvailableValue}>{inr(available)}</Text>
          </View>
          <Text style={styles.heroHint}>
            {[
              'Minimum payout ' + inr(minWithdraw),
              heldToday > 0 ? "Today's earnings unlock after 11:59 PM" : null,
              !hasBank ? 'Add a bank account to receive payouts' : null,
              hasBank && !bankVerified ? `Bank: ${bankStatusLabel}` : null,
              !showPayoutStatus ? verificationStatus : null,
              hasBank && bankVerified && !payoutPending && available < minWithdraw ? 'Balance below minimum' : null,
              canWithdrawApi ? null : null,
            ].filter(Boolean).join(' · ')}
          </Text>
          <Pressable onPress={editBank} style={styles.bankStatusRow}>
            <Text style={[styles.bankStatusText, { color: bankStatusColor }]}>Bank · {bankStatusLabel}</Text>
            {bankVerificationStatus === 'invalid' && bankVerificationRemarks ? (
              <Text style={styles.bankRemarks}>{bankVerificationRemarks}</Text>
            ) : null}
            {!hasBank || bankVerificationStatus === 'invalid' || bankVerificationStatus === 'unverified' ? (
              <Text style={styles.bankFixLink}>{hasBank ? 'Update bank details' : 'Add bank details'}</Text>
            ) : null}
          </Pressable>
        </View>

        {error ? <Text accessibilityLiveRegion="polite" style={[shared.fieldError, styles.banner]}>{error}</Text> : null}

        <View style={styles.summaryRow}>
          {summary.map((item) => (
            <View key={item.label} style={styles.summaryItem}>
              <Text style={styles.statLabel}>{item.label}</Text>
              <Text style={styles.statValue}>{inr(item.value)}</Text>
            </View>
          ))}
        </View>

        <View accessibilityRole="tablist" style={styles.tabs}>
          {([
            ['activity', 'Activity'],
            ['totals', 'All-time'],
            ['payouts', 'Payouts'],
          ] as const).map(([key, label]) => (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: section === key }}
              onPress={() => setSection(key)}
              style={[styles.tab, section === key && styles.tabOn]}
            >
              <Text style={[styles.tabText, section === key && styles.tabTextOn]}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {section === 'activity' ? (
          <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              {period === 'day' ? (isToday ? 'Today by activity' : selectedDay?.label) : periodTotals.label}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayRow}>
              {([
                ['day', 'Day'],
                ['week', 'This week'],
                ['month', 'This month'],
                ['all', 'All time'],
              ] as const).map(([key, label]) => (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: period === key }}
                  onPress={() => {
                    setPeriod(key);
                    if (key !== 'day') setShowTransactions(false);
                  }}
                  style={[styles.dayChip, period === key && styles.dayChipOn]}
                >
                  <Text style={[styles.dayChipLabel, period === key && styles.dayChipLabelOn]}>{label}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={styles.activitySummary}>
              {([
                ['chatbubbles-outline', 'Chat', periodTotals.chat],
                ['call-outline', 'Voice', periodTotals.audio],
                ['videocam-outline', 'Video', periodTotals.video],
                ['gift-outline', 'Referral', periodTotals.referral || (period === 'all' ? (earnings?.breakdown?.referral ?? 0) : 0)],
              ] as const).map(([icon, label, value]) => (
                <View key={label} style={styles.activityTile}>
                  <Ionicons name={icon} size={16} color={colors.success} />
                  <Text style={styles.statLabel}>{label}</Text>
                  <Text style={styles.statValue}>{inr(value)}</Text>
                </View>
              ))}
            </View>
            {period === 'day' && days.some((day) => day.label !== 'Today') ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayRow}>
                {[{ date: null, label: 'Today', total: today }, ...days.filter((day) => day.label !== 'Today')].map((day) => (
                  <Pressable
                    key={day.date ?? 'today'}
                    accessibilityRole="button"
                    accessibilityState={{ selected: day.date === selectedDate }}
                    onPress={() => {
                      setSelectedDate(day.date);
                      setShowTransactions(false);
                    }}
                    style={[styles.dayChip, day.date === selectedDate && styles.dayChipOn]}
                  >
                    <Text style={[styles.dayChipLabel, day.date === selectedDate && styles.dayChipLabelOn]}>{day.label}</Text>
                    <Text style={styles.dayChipValue}>{inr(day.total)}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
            {period === 'day' && (selectedDay?.count || previewTransactions.length) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showTransactions }}
                onPress={() => setShowTransactions((visible) => !visible)}
                style={styles.transactionsToggle}
              >
                <Text style={styles.editBankText}>
                  {showTransactions ? 'Hide transactions' : 'View transactions'}
                  {' '}({selectedDay?.count || previewTransactions.length})
                </Text>
                <Ionicons name={showTransactions ? 'chevron-up' : 'chevron-down'} size={17} color={colors.plumMid} />
              </Pressable>
            ) : period === 'day' ? (
              <Text style={styles.empty}>No paid chats or calls for this day.</Text>
            ) : (
              <Text style={styles.help}>Period total {inr(periodTotals.total)}. Open Day to browse transactions.</Text>
            )}
            {period === 'day' && showTransactions ? (
              <View style={styles.list}>
                {transactions.map((item) => (
                  <View key={item.id} style={styles.activityRow}>
                    <View style={styles.activityCopy}>
                      <Text style={styles.activityLabel}>{item.label}</Text>
                      <Text style={styles.activityDetail}>{[item.detail, item.time].filter(Boolean).join(' · ')}</Text>
                    </View>
                    <Text style={[styles.activityAmount, styles.activityPlus]}>+{inr(item.amount)}</Text>
                  </View>
                ))}
                {dayError ? <Text accessibilityLiveRegion="polite" style={shared.fieldError}>{dayError}</Text> : null}
                {dayLoading ? <Text style={styles.help}>Loading transactions…</Text> : null}
                {(dayCursor || dayError || canLoadMoreDay) ? (
                  <Button
                    title={dayError ? 'Retry' : 'Load more'}
                    variant="ghost"
                    loading={dayLoading}
                    onPress={() => void loadDayActivity(dayCursor ?? undefined)}
                  />
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        {section === 'totals' ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>All-time total</Text>
            <View style={styles.breakList}>
              <BreakRow
                icon="chatbubbles"
                label="Chat"
                sub={`${earnings?.stats?.messages ?? 0} messages`}
                value={inr(earnings?.breakdown?.chat ?? 0)}
                rate={
                  earnings?.earningRates
                    ? `${inrRate(earnings.earningRates.chatPerMessageInr)}/message`
                    : ''
                }
              />
              <BreakRow
                icon="call"
                label="Voice calls"
                sub={`${earnings?.stats?.audioCalls ?? 0} calls · ${earnings?.stats?.audioMinutes ?? 0} min`}
                value={inr(earnings?.breakdown?.audio ?? 0)}
                rate={
                  earnings?.earningRates
                    ? `${inrRate(earnings.earningRates.voicePerMinuteInr)}/min`
                    : ''
                }
              />
              <BreakRow
                icon="videocam"
                label="Video calls"
                sub={`${earnings?.stats?.videoCalls ?? 0} calls · ${earnings?.stats?.videoMinutes ?? 0} min`}
                value={inr(earnings?.breakdown?.video ?? 0)}
                rate={
                  earnings?.earningRates
                    ? `${inrRate(earnings.earningRates.videoOpenPerMinuteInr)}/min`
                    : ''
                }
              />
              <BreakRow
                icon="gift"
                label="Referral rewards"
                sub="One-time rewards after referred members earn"
                value={inr(earnings?.breakdown?.referral ?? 0)}
                rate=""
              />
            </View>
          </View>
        ) : null}

        {section === 'payouts' ? (
          <View style={styles.section}>
            <View style={styles.bankCard}>
              <View style={styles.bankRow}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>Bank account</Text>
                <Text style={[styles.bankStatusText, { color: bankStatusColor }]}>{bankStatusLabel}</Text>
                <Text style={styles.bankValue}>{earnings?.bank?.bankName || 'No bank account added'}</Text>
                {earnings?.bank?.accountNumber ? (
                  <Text style={styles.help}>Account ending in {earnings.bank.accountNumber.slice(-4)}</Text>
                ) : null}
                {bankVerificationStatus === 'invalid' && bankVerificationRemarks ? (
                  <Text style={styles.bankRemarks}>{bankVerificationRemarks}</Text>
                ) : null}
              </View>
              {(!hasBank || bankVerificationStatus !== 'verified') ? (
                <Pressable accessibilityRole="button" style={styles.editBank} onPress={editBank}>
                  <Ionicons name="create-outline" size={17} color={colors.plumMid} />
                  <Text style={styles.editBankText}>{hasBank ? 'Update bank details' : 'Add bank details'}</Text>
                </Pressable>
              ) : (
                <Pressable accessibilityRole="button" style={styles.editBank} onPress={editBank}>
                  <Ionicons name="create-outline" size={17} color={colors.plumMid} />
                  <Text style={styles.editBankText}>Change bank (needs re-verification)</Text>
                </Pressable>
              )}
            </View>
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Payout history</Text>
              <View style={styles.filterRow}>
                {(
                  [
                    ['all', 'All'],
                    ['pending', 'Pending'],
                    ['paid', 'Paid'],
                    ['rejected', 'Rejected'],
                  ] as const
                ).map(([key, label]) => (
                  <Pressable
                    key={key}
                    onPress={() => setWithdrawFilter(key)}
                    style={[styles.filterChip, withdrawFilter === key && styles.filterChipOn]}
                  >
                    <Text style={[styles.filterText, withdrawFilter === key && styles.filterTextOn]}>{label}</Text>
                  </Pressable>
                ))}
              </View>
              {withdrawals.length ? (
                <View style={styles.list}>
                  {withdrawals.map((row) => {
                    const meta = statusMeta(row.status);
                    return (
                      <View key={row.id} style={styles.rowCard}>
                        <View style={styles.rowTop}>
                          <Text style={styles.rowAmount}>{inr(row.amount)}</Text>
                          <View style={[styles.badge, { backgroundColor: meta.bg }]}>
                            <Text style={[styles.badgeText, { color: meta.color }]}>{meta.label}</Text>
                          </View>
                        </View>
                        <Text style={styles.rowTime}>{row.time || '—'}</Text>
                        {row.bank?.bankName ? (
                          <Text style={styles.rowDetail}>
                            {row.bank.legalName} · {row.bank.bankName}
                          </Text>
                        ) : null}
                        {row.adminNote ? (
                          <Text style={styles.rowDetail}>Note: {row.adminNote}</Text>
                        ) : null}
                        {row.status === 'pending' ? (
                          <Pressable style={styles.cancelLink} onPress={() => onCancel(row)} disabled={busy}>
                            <Text style={styles.cancelLinkText}>Cancel request</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              ) : !historyLoading && !historyError ? (
                <Text style={styles.empty}>No payouts yet.</Text>
              ) : null}
              {historyError ? <Text accessibilityLiveRegion="polite" style={shared.fieldError}>{historyError}</Text> : null}
              {historyLoading && !withdrawals.length ? <Text style={styles.help}>Loading payout history…</Text> : null}
              {historyCursor || historyError ? (
                <Button
                  title={historyError ? 'Retry' : 'Load more'}
                  variant="ghost"
                  loading={historyLoading}
                  onPress={() => void loadHistory(historyCursor ?? undefined)}
                />
              ) : historyLoading && withdrawals.length ? <Text style={styles.help}>Loading more…</Text> : null}
            </View>
          </View>
        ) : null}
      </ScrollView>
      {showMinimum && (
        <Modal transparent animationType="fade" visible onRequestClose={() => setShowMinimum(false)}>
          <View style={styles.payoutOverlay}>
            <View style={styles.payoutSheet}>
              <Ionicons name="wallet-outline" size={30} color={colors.accentBright} />
              <Text accessibilityRole="header" style={shared.heading}>You?re building your balance</Text>
              <Text style={shared.help}>
                {videoVerificationEnabled && !payoutVerified
                  ? 'Reach the minimum and complete verification to request a withdrawal.'
                  : 'Reach the minimum to request a withdrawal to your bank account.'}
              </Text>
              <View style={shared.rowBetween}>
                <Text style={shared.label}>Minimum withdrawal</Text>
                <Text style={shared.label}>{inr(minWithdraw)}</Text>
              </View>
              <View style={shared.rowBetween}>
                <Text style={shared.label}>Available to withdraw</Text>
                <Text style={shared.label}>{inr(available)}</Text>
              </View>
              <View style={shared.rowBetween}>
                <Text style={shared.label}>Amount left to earn</Text>
                <Text style={shared.label}>{inr(Math.max(0, minWithdraw - available))}</Text>
              </View>
              <Button title="Got it" onPress={() => setShowMinimum(false)} />
            </View>
          </View>
        </Modal>
      )}
      {showVerification && videoVerificationEnabled && (
        <PayoutVerification
          onClose={() => { setShowVerification(false); void load(); }}
          onRecorded={(challenge, uri) => { void uploadVerification(challenge, uri); }}
        />
      )}
    </KeyboardAvoidingView>
  );
}

function BreakRow({
  icon,
  label,
  sub,
  value,
  rate,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  sub: string;
  value: string;
  rate: string;
}) {
  return (
    <View style={styles.breakRow}>
      <View style={styles.breakIcon}>
        <Ionicons name={icon} size={16} color={colors.success} />
      </View>
      <View style={styles.breakCopy}>
        <Text style={styles.breakLabel}>{label}</Text>
        <Text style={styles.breakSub}>{sub}</Text>
        {rate ? <Text style={styles.breakRate}>{rate}</Text> : null}
      </View>
      <Text style={styles.breakValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  payoutOverlay: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: '#000a' },
  payoutSheet: { borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.elev, padding: spacing.lg, gap: spacing.md },
  content: {
    padding: spacing.md,
    paddingBottom: 40,
    gap: 12,
  },
  hero: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(125,222,176,0.35)',
    backgroundColor: 'rgba(22,53,40,0.92)',
    padding: 14,
    gap: 8,
  },
  heroTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  heroBalance: { flexGrow: 1, flexShrink: 1, minWidth: 124, gap: 2 },
  heroKicker: {
    color: 'rgba(125,222,176,0.85)',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  heroValue: {
    color: '#7ddeb0',
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  heroSub: {
    color: 'rgba(248,242,246,0.75)',
    fontSize: 13,
    fontWeight: '600',
  },
  heroAvailable: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 8 },
  heroAvailableValue: { color: colors.heading, fontWeight: '800', fontSize: 15 },
  heroHint: { color: 'rgba(248,242,246,0.75)', fontSize: 12, lineHeight: 17 },
  bankStatusRow: { marginTop: 10, gap: 4 },
  bankStatusText: { fontSize: 13, fontWeight: '700' },
  bankRemarks: { color: 'rgba(248,242,246,0.8)', fontSize: 12, lineHeight: 16 },
  bankFixLink: { color: colors.accentBright, fontSize: 12, fontWeight: '600', marginTop: 2 },
  dayRow: {
    gap: 8,
    paddingRight: 4,
  },
  dayChip: {
    minWidth: 82,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    paddingHorizontal: 12,
    paddingVertical: 7,
    gap: 2,
  },
  dayChipOn: {
    borderColor: 'rgba(125,222,176,0.7)',
    backgroundColor: 'rgba(22,53,40,0.95)',
  },
  dayChipLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  dayChipLabelOn: {
    color: '#7ddeb0',
  },
  dayChipValue: {
    color: colors.heading,
    fontSize: 14,
    fontWeight: '800',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  filterChipOn: {
    borderColor: 'rgba(255,107,134,0.7)',
    backgroundColor: colors.accentSoft,
  },
  filterText: {
    color: colors.muted,
    fontSize: 12.5,
    fontWeight: '800',
  },
  filterTextOn: {
    color: colors.heading,
  },
  banner: { marginTop: -4 },
  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    padding: 10,
  },
  summaryItem: { flexGrow: 1, flexBasis: '28%', minWidth: 72, gap: 3 },
  statLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  statValue: {
    color: colors.heading,
    fontSize: 15,
    fontWeight: '800',
  },
  section: { gap: 10 },
  tabs: { flexDirection: 'row', borderRadius: 14, backgroundColor: colors.elev, padding: 4, gap: 4 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 8, minHeight: 42, borderRadius: 10 },
  tabOn: { backgroundColor: colors.accentSoft },
  tabText: { color: colors.muted, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  tabTextOn: { color: colors.heading },
  activitySummary: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  activityTile: {
    flexBasis: '28%',
    flexGrow: 1,
    minWidth: 72,
    padding: 9,
    borderRadius: 12,
    backgroundColor: colors.elev,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 3,
  },
  transactionsToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 42, alignSelf: 'flex-start' },
  sectionTitle: {
    color: colors.heading,
    fontSize: 16,
    fontWeight: '600',
  },
  help: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
  },
  bankCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    padding: 14,
    gap: 10,
  },
  bankRow: { gap: 2 },
  bankValue: {
    color: colors.heading,
    fontSize: 15,
    fontWeight: '700',
  },
  editBank: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 2,
    minHeight: 42,
  },
  editBankText: {
    color: colors.plumMid,
    fontWeight: '700',
    fontSize: 13,
  },
  withdrawBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#7ddeb0',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    minHeight: 44,
  },
  withdrawBtnDisabled: {
    opacity: 0.45,
  },
  withdrawBtnText: {
    color: '#041812',
    fontWeight: '800',
    fontSize: 12.5,
  },
  form: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(125,222,176,0.3)',
    backgroundColor: 'rgba(22,53,40,0.35)',
    padding: 14,
    gap: 8,
  },
  inputLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    borderRadius: 12,
    color: colors.heading,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: '700',
  },
  inputArea: {
    minHeight: 64,
    textAlignVertical: 'top',
    fontWeight: '500',
  },
  formActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  formBtn: { flex: 1 },
  breakList: { gap: 8 },
  breakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    padding: 12,
  },
  breakIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(125,222,176,0.14)',
  },
  breakCopy: { flex: 1, minWidth: 0, gap: 1 },
  breakLabel: { color: colors.heading, fontWeight: '700', fontSize: 14 },
  breakSub: { color: colors.muted, fontSize: 12 },
  breakRate: { color: 'rgba(125,222,176,0.8)', fontSize: 11, fontWeight: '600' },
  breakValue: { color: colors.heading, fontWeight: '800', fontSize: 15 },
  list: { gap: 8 },
  rowCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    padding: 12,
    gap: 4,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowAmount: {
    color: colors.heading,
    fontWeight: '800',
    fontSize: 16,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  rowTime: { color: colors.muted, fontSize: 12 },
  rowDetail: { color: colors.softText, fontSize: 12 },
  cancelLink: { marginTop: 4, alignSelf: 'flex-start' },
  cancelLinkText: { color: colors.danger, fontWeight: '700', fontSize: 12.5 },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elev,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  activityCopy: { flex: 1, minWidth: 0, gap: 2 },
  activityLabel: { color: colors.heading, fontWeight: '700', fontSize: 14 },
  activityDetail: { color: colors.muted, fontSize: 12 },
  activityAmount: { fontWeight: '800', fontSize: 14 },
  activityPlus: { color: '#7ddeb0' },
  empty: { color: colors.muted, fontSize: 13 },
});
