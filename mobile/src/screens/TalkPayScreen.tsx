import { appErrorMessage, reportAppFailure } from '../utils/appFailure';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { likeProfile } from '../api/discover';
import {
  confirmCoinPurchase,
  fetchTalkPlansCached,
  fetchWalletRecharges,
  purchaseCoinPack,
  type CoinPack,
  type WalletRecharge,
} from '../api/talkPlans';
import { openCashfreeCheckout, openRazorpayCheckout } from '../billing/nativeCheckout';
import { Button } from '../components/Button';
import { useSystemBottomInset } from '../hooks/useSystemBottomInset';
import { useAppStats } from '../context/AppStatsContext';
import { useAuth } from '../context/AuthContext';
import { openLegalDoc } from '../navigation/openLegal';
import type { AppStackParamList } from '../navigation/types';
import { DEFAULT_COIN_RATES, neededCoins, type CoinRates, type TalkAction } from '../utils/talkAccess';
import { colors, radius, shared, spacing } from '../theme/styles';

type Props = NativeStackScreenProps<AppStackParamList, 'TalkPay'>;

const FALLBACK_PACKS: CoinPack[] = [
  { key: 'pack_49', coins: 49, price: 49, label: 'Starter' },
  { key: 'pack_99', coins: 99, price: 99, label: 'Plus' },
  { key: 'pack_199', coins: 199, price: 199, label: 'Popular', badge: 'Popular' },
  { key: 'pack_299', coins: 299, price: 299, label: 'Standard' },
  { key: 'pack_499', coins: 499, price: 499, label: 'Value' },
  { key: 'pack_999', coins: 999, price: 999, label: 'Mega' },
  { key: 'pack_1999', coins: 1999, price: 1999, label: 'Ultra', badge: 'Best' },
];

function formatInr(n: number) {
  return Number(n).toLocaleString('en-IN', {
    minimumFractionDigits: Number(n) % 1 ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

function paymentErrorMessage(error: unknown) {
  const raw = error instanceof Error
    ? error.message
    : error && typeof error === 'object' && 'description' in error && typeof error.description === 'string'
      ? error.description
      : '';
  const normalized = raw.toLowerCase();
  const missingNativeCheckout =
    (normalized.includes('cannot read property') || normalized.includes('cannot read properties')) &&
    normalized.includes('null') &&
    (normalized.includes('open') || normalized.includes('webpayment'));

  if (missingNativeCheckout || normalized.includes('native module is missing')) {
    return 'This install does not include Ixoya’s native payment checkout. Install the Ixoya development build instead of Expo Go, then try again.';
  }
  return raw || 'Purchase failed.';
}

export function TalkPayScreen({ route, navigation }: Props) {
  const { action, profileId, profileName, conversationId: conversationIdParam } = route.params;
  const { setUser, user } = useAuth();
  const { refreshStats } = useAppStats();
  const bottomInset = useSystemBottomInset();
  const cached = fetchTalkPlansCached.peek();
  const [packs, setPacks] = useState<CoinPack[]>(
    cached?.coinPacks?.length ? cached.coinPacks : FALLBACK_PACKS,
  );
  const [rates, setRates] = useState<CoinRates>(
    cached?.rates ? { ...DEFAULT_COIN_RATES, ...cached.rates } : DEFAULT_COIN_RATES,
  );
  const balance = Number(user?.coins ?? cached?.balance ?? 0);
  const [recharges, setRecharges] = useState<WalletRecharge[]>([]);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const pending = pendingId !== null && !recharges.some(recharge => recharge.id === pendingId && recharge.walletCredited);
  const [selected, setSelected] = useState(
    (cached?.coinPacks?.[2]?.key || cached?.coinPacks?.[0]?.key || FALLBACK_PACKS[2]?.key) ?? '',
  );
  const [paying, setPaying] = useState(false);
  const [continuing, setContinuing] = useState(false);
  const [error, setError] = useState('');

  const resumeTarget = useCallback(async () => {
    const wantsCall = action === 'call' || action === 'video';
    if (!wantsCall && conversationIdParam && conversationIdParam > 0) {
      navigation.replace('ChatThread', {
        id: conversationIdParam,
        name: profileName || 'Chat',
        profileId,
      });
      return;
    }
    if (!profileId) {
      navigation.goBack();
      return;
    }
    if (wantsCall) {
      navigation.replace('Call', {
        kind: action === 'call' ? 'audio' : 'video',
        profileId,
        profileName,
      });
      return;
    }
    navigation.replace('ChatThread', {
      name: profileName || 'Chat',
      profileId,
    });
    void likeProfile(profileId).catch(reportAppFailure);
  }, [action, conversationIdParam, navigation, profileId, profileName]);

  const afterSuccess = useCallback(async () => {
    if (profileId || (conversationIdParam && conversationIdParam > 0)) {
      await resumeTarget();
      return;
    }
    navigation.reset({
      index: 0,
      routes: [{ name: 'Tabs', params: { screen: 'Home' } }],
    });
  }, [conversationIdParam, navigation, profileId, resumeTarget]);

  useEffect(() => {
    let alive = true;
    fetchTalkPlansCached(true)
      .then((res) => {
        if (!alive) return;
        const nextPacks = res.coinPacks?.length ? res.coinPacks : FALLBACK_PACKS;
        const nextRates = { ...DEFAULT_COIN_RATES, ...(res.rates || {}) };
        setPacks(nextPacks);
        setRates(nextRates);
        setSelected((prev) =>
          nextPacks.some((p) => p.key === prev) ? prev : nextPacks[2]?.key || nextPacks[0]?.key || '',
        );
      })
      .catch((e) => {
        if (!alive) return;
        setError(appErrorMessage(e, 'Could not load wallet options.'));
      });
    return () => {
      alive = false;
    };
  }, []);

  useFocusEffect(useCallback(() => {
    let active = true;
    let reading = false;
    async function load() {
      if (reading || !active) return;
      reading = true;
      try {
        const result = await fetchWalletRecharges();
        if (active) setRecharges(result.recharges);
      } catch {
        // The next foreground refresh retries temporary failures.
      } finally {
        reading = false;
      }
    }
    void load();
    const timer = setInterval(load, 8000);
    return () => { active = false; clearInterval(timer); };
  }, []));

  const selectedPack = packs.find((p) => p.key === selected);
  const need = neededCoins(action as TalkAction, rates);
  const hasEnough = balance + 0.0001 >= need;
  const hasReturnTarget = !!(profileId || conversationIdParam);
  const list = packs.length ? packs : FALLBACK_PACKS;

  const pay = async () => {
    if (!selected) {
      setError('Choose a plan to continue.');
      return;
    }
    setPaying(true);
    setError('');
    setPendingId(null);
    let completedCheckoutId: number | null = null;
    try {
      const res = await purchaseCoinPack(selected, '/app/pay');
      if (res.demo && res.user) {
        setUser(res.user);
        fetchTalkPlansCached.invalidate();
        if (navigation.isFocused()) await afterSuccess();
        return;
      }
      if (!res.orderId) throw new Error('Payment order is missing. Please try again.');
      if (Platform.OS === 'web') {
        if (!res.checkoutUrl) throw new Error('The checkout link is unavailable.');
        window.location.assign(res.checkoutUrl);
        return;
      }

      let confirmed;
      if (res.provider === 'razorpay') {
        if (!res.razorpayKeyId || !res.razorpayOrderId || !res.amountPaise) {
          throw new Error('Razorpay order details are missing. Please try again.');
        }
        const payment = await openRazorpayCheckout({
          key: res.razorpayKeyId,
          amount: res.amountPaise,
          currency: res.currency || 'INR',
          orderId: res.razorpayOrderId,
          description: `Ixoya wallet · ${selectedPack?.label || selected}`,
          customer: res.customer,
        });
        completedCheckoutId = res.paymentId;
        confirmed = await confirmCoinPurchase(res.orderId, payment);
      } else if (res.provider === 'cashfree') {
        if (!res.paymentSessionId) throw new Error('Cashfree payment session is missing. Please try again.');
        await openCashfreeCheckout({
          paymentSessionId: res.paymentSessionId,
          orderId: res.orderId,
          environment: res.environment || 'sandbox',
        });
        completedCheckoutId = res.paymentId;
        confirmed = await confirmCoinPurchase(res.orderId);
      } else {
        throw new Error(`Unsupported payment provider: ${res.provider || 'unknown'}.`);
      }

      fetchTalkPlansCached.invalidate();
      void refreshStats();
      if (confirmed.credited || confirmed.walletCredited || confirmed.status === 'paid') {
        if (navigation.isFocused()) await afterSuccess();
      } else {
        setPendingId(completedCheckoutId);
      }
    } catch (e) {
      if (completedCheckoutId !== null) {
        setPendingId(completedCheckoutId);
        void refreshStats();
      } else if (paymentErrorMessage(e) !== 'Purchase cancelled.') {
        setError(appErrorMessage(e, 'Could not complete the purchase.'));
      }
    } finally {
      setPaying(false);
    }
  };

  const continueNow = async () => {
    setContinuing(true);
    setError('');
    try {
      await resumeTarget();
    } catch (e) {
      setError(appErrorMessage(e, 'Could not continue.'));
      setContinuing(false);
    }
  };

  return (
    <View style={shared.screen}>
    <ScrollView style={styles.scroll} contentContainerStyle={styles.pad} showsVerticalScrollIndicator={false}>
      <View style={styles.balanceCard}>
        <Text style={styles.balanceLabel}>Current balance</Text>
        <Text style={styles.balanceValue}>
          {'\u20B9'}{Number(balance).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </Text>
      </View>

      <View style={styles.sectionHead}>
        <View>
          <Text style={styles.sectionTitle}>Choose a plan</Text>
        </View>
      </View>

      <View style={styles.grid}>
        {list.map((p, i) => {
          const on = selected === p.key;
          const badge = p.badge || (i === 2 ? 'Popular' : null);
          return (
            <Pressable
              key={p.key}
              onPress={() => setSelected(p.key)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={({ pressed }) => [styles.packCard, on && styles.packCardOn, pressed && styles.packCardPressed]}
            >
              <View style={styles.planRow}>
                <View style={styles.planCopy}>
                  <Text style={[styles.price, on && styles.priceOn]}>{'\u20B9'}{formatInr(p.price)}</Text>
                  <Text style={styles.coinCaption}>{'\u20B9'}{formatInr(p.coins)} wallet credit</Text>
                </View>
                <View style={styles.planAction}>
                  {badge ? <Text style={styles.pillText}>{badge}</Text> : null}
                  <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={22}
                    color={on ? colors.accentBright : colors.muted} />
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>

      {pending && <Text accessibilityRole="alert" style={styles.subtitle}>
        Payment confirmation is pending. Your wallet will update automatically once the payment is confirmed, even if you leave this screen.
      </Text>}
      {recharges.length > 0 && <View style={styles.rechargeList}>
        <Text style={styles.sectionTitle}>Recent recharges</Text>
        {recharges.map(recharge => <View key={recharge.id} style={styles.rechargeRow}>
          <Text style={styles.rechargeAmount}>{recharge.currency === 'INR' ? '\u20B9' : recharge.currency + ' '}{formatInr(recharge.amount)}</Text>
          <Text style={styles.legalNote}>{recharge.status.replace('_', ' ').replace(/^./, letter => letter.toUpperCase())}
            {recharge.createdAt ? ' · ' + new Date(recharge.createdAt).toLocaleDateString('en-IN') : ''}
          </Text>
        </View>)}
      </View>}
      {error ? (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
    </ScrollView>

      <View style={[styles.foot, { paddingBottom: Math.max(bottomInset, spacing.md) }]}>
        <View style={styles.secureNote}>
          <Ionicons name="lock-closed-outline" size={14} color={colors.softText} />
          <Text style={styles.legalNote}>Pay securely in Ixoya. Your wallet updates after payment confirmation.</Text>
        </View>
        <Text style={styles.legalNote}>
          By paying you agree to our{' '}
          <Text style={styles.legalLink} onPress={() => openLegalDoc(navigation, 'terms')}>
            Terms
          </Text>
          .
        </Text>
        <Button
          title={selectedPack ? `Pay \u20B9${formatInr(selectedPack.price)}` : 'Select a plan'}
          leftIcon={<Ionicons name="lock-closed" size={15} color="#2a0a14" />}
          block
          loading={paying}
          onPress={pay}
        />
        <Pressable
          onPress={() => (hasReturnTarget ? void continueNow() : navigation.goBack())}
          disabled={continuing}
          style={styles.later}
        >
          <Text style={styles.laterText}>
            {hasEnough && hasReturnTarget ? 'Continue' : hasReturnTarget ? 'Later' : 'Back'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  pad: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
  },
  scroll: { flex: 1 },
  rechargeList: { marginTop: 16 },
  rechargeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 8 },
  rechargeAmount: { color: colors.heading, fontWeight: '600' },
  intro: {
    marginBottom: spacing.lg,
  },
  eyebrow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  eyebrowText: {
    color: colors.accentBright,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  title: {
    color: colors.heading,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  subtitle: {
    color: colors.softText,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  balanceCard: {
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 24,
    backgroundColor: colors.elev,
    borderWidth: 1,
    borderColor: colors.border,
  },
  balanceTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  balanceIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,141,163,0.13)',
    borderWidth: 1,
    borderColor: 'rgba(255,141,163,0.2)',
  },
  balanceLabel: {
    color: colors.softText,
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.success,
  },
  balanceValue: {
    color: colors.success,
    fontSize: 22,
    fontWeight: '700',
    marginTop: 3,
  },
  balanceHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 7,
  },
  balanceHint: {
    color: '#d8bfce',
    fontSize: 11,
    fontWeight: '500',
  },
  balanceOrb: {
    position: 'absolute',
    right: -35,
    top: -64,
    width: 150,
    height: 150,
    borderRadius: 75,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,107,134,0.035)',
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 13,
  },
  sectionTitle: {
    color: colors.heading,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  sectionSubtitle: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 3,
  },
  packCount: {
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingVertical: 6,
    paddingHorizontal: 9,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  packCountText: {
    color: colors.softText,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  packCard: {
    width: '100%',
    minHeight: 68,
    borderRadius: radius.md,
    paddingHorizontal: 15,
    paddingVertical: 12,
    marginBottom: 9,
    backgroundColor: colors.elev,
    borderWidth: 1,
    borderColor: colors.border,
  },
  packCardOn: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentBright,
    borderWidth: 1.5,
  },
  packCardPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
  cardTop: {
    minHeight: 29,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  coinIcon: {
    width: 29,
    height: 29,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,141,163,0.12)',
  },
  coinIconOn: {
    backgroundColor: colors.accentBright,
  },
  pill: {
    backgroundColor: 'rgba(255,141,163,0.14)',
    borderRadius: radius.pill,
    paddingVertical: 4,
    paddingHorizontal: 7,
  },
  pillOn: {
    backgroundColor: colors.accentBright,
  },
  pillText: {
    color: colors.accentBright,
    fontSize: 9,
    fontWeight: '800',
  },
  pillTextOn: {
    color: '#301322',
  },
  radioDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  coins: {
    color: colors.heading,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginTop: 1,
  },
  coinsOn: {
    color: colors.accentBright,
  },
  coinCaption: {
    color: colors.softText,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
    marginTop: 1,
  },
  cardDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.12)',
    marginTop: 10,
    marginBottom: 8,
  },
  cardBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  priceLabel: { color: colors.muted, fontSize: 12 },
  planRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  planCopy: { gap: 3 },
  planAction: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  price: { color: colors.text, fontSize: 17, fontWeight: '700' },
  priceOn: {
    color: colors.accentBright,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,100,130,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,100,130,0.24)',
    marginTop: 2,
  },
  errorText: {
    flex: 1,
    color: colors.danger,
    fontSize: 13,
    lineHeight: 18,
  },
  foot: {
    marginTop: 0,
    gap: 8,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
  secureNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legalNote: {
    color: colors.softText,
    fontSize: 10,
    lineHeight: 15,
  },
  legalLink: {
    color: colors.heading,
    textDecorationLine: 'underline',
  },
  later: {
    alignSelf: 'center',
    marginTop: 5,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  laterText: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: '700',
  },
});
