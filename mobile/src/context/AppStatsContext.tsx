import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import type { CallSession } from '../api/calls';
import { fetchTodayEarnings } from '../api/earnings';
import type { SupportChatSummary } from '../api/support';
import { fetchPulse } from '../api/pulse';
import { useAuth } from './AuthContext';
import type { AppNotification } from '../types';

type AppStats = {
  unread: number;
  unreadMessages: number;
  todayEarningsInr: number;
  supportChat: SupportChatSummary | null;
};

type ToastPayload = {
  id: number;
  title: string;
  body: string;
  href: string | null;
  type: string;
};

type AppStatsContextValue = {
  unread: number;
  unreadMessages: number;
  todayEarningsInr: number;
  supportChat: SupportChatSummary | null;
  incomingCall: CallSession | null;
  toast: ToastPayload | null;
  dismissToast: () => void;
  dismissIncomingCall: (callId: number) => void;
  refreshStats: () => Promise<void>;
};

const EMPTY_STATS: AppStats = {
  unread: 0,
  unreadMessages: 0,
  todayEarningsInr: 0,
  supportChat: null,
};

const AppStatsContext = createContext<AppStatsContextValue>({
  ...EMPTY_STATS,
  incomingCall: null,
  toast: null,
  dismissToast: () => undefined,
  dismissIncomingCall: () => undefined,
  refreshStats: async () => undefined,
});
const UnreadMessagesContext = createContext(0);

export function AppStatsProvider({ children }: { children: React.ReactNode }) {
  const { token, setUser, user } = useAuth();
  const [stats, setStats] = useState<AppStats>(EMPTY_STATS);
  const [toast, setToast] = useState<ToastPayload | null>(null);
  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);
  const seenNotifRef = useRef(0);
  const dismissedCallsRef = useRef<Set<number>>(new Set());
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userRef = useRef(user);
  const inFlightRef = useRef(false);
  const lastEarnFetchRef = useRef(0);
  const lastAuthCoinWriteRef = useRef(0);
  userRef.current = user;

  const dismissToast = useCallback(() => {
    setToast(null);
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
      toastTimer.current = null;
    }
  }, []);

  const dismissIncomingCall = useCallback((callId: number) => {
    if (callId > 0) dismissedCallsRef.current.add(callId);
    setIncomingCall((prev) => (prev?.id === callId ? null : prev));
  }, []);

  const showToast = useCallback(
    (note: AppNotification) => {
      const settings = userRef.current?.settings;
      if (
        settings &&
        typeof settings === 'object' &&
        (settings as { doNotDisturb?: boolean }).doNotDisturb
      ) {
        return;
      }
      dismissToast();
      setToast({
        id: note.id,
        title: note.title,
        body: note.body,
        href: note.href,
        type: note.type,
      });
      toastTimer.current = setTimeout(() => {
        setToast(null);
        toastTimer.current = null;
      }, 4500);
    },
    [dismissToast],
  );

  const refreshStats = useCallback(async () => {
    if (!token) {
      setStats(EMPTY_STATS);
      setIncomingCall(null);
      seenNotifRef.current = 0;
      return;
    }
    // Skip until profile is complete — avoids Unauthenticated / empty-dashboard noise on Create account.
    if (!userRef.current?.registrationComplete) {
      setStats(EMPTY_STATS);
      setIncomingCall(null);
      return;
    }
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    const memberId = userRef.current?.id;
    try {
      const res = await fetchPulse();
      if (userRef.current?.id !== memberId) return;
      const isWoman = userRef.current?.gender === 'Woman';
      const pulseEarnings = Number(res.stats?.todayEarningsInr);
      const hasPulseEarnings = isWoman && Number.isFinite(pulseEarnings);

      if (userRef.current?.id !== memberId) return;
      setStats((prev) => {
        const unread = res.stats?.unread ?? 0;
        const unreadMessages = res.stats?.unreadMessages ?? 0;
        const todayEarningsInr = hasPulseEarnings ? pulseEarnings : (isWoman ? prev.todayEarningsInr : 0);
        const supportChat = res.supportChat ?? null;
        if (
          JSON.stringify(prev.supportChat) === JSON.stringify(supportChat) &&
          prev.unread === unread &&
          prev.unreadMessages === unreadMessages &&
          prev.todayEarningsInr === todayEarningsInr
        ) {
          return prev;
        }
        return { unread, unreadMessages, todayEarningsInr, supportChat };
      });

      // Fallback earnings fetch when pulse has not started returning the field yet.
      const now = Date.now();
      if (isWoman && !hasPulseEarnings && now - lastEarnFetchRef.current > 8000) {
        lastEarnFetchRef.current = now;
        void fetchTodayEarnings().then((earn) => {
          if (userRef.current?.id !== memberId) return;
          const todayEarningsInr = earn.earnings?.todayEarningsInr ?? 0;
          setStats((prev) => prev.todayEarningsInr === todayEarningsInr
            ? prev
            : { ...prev, todayEarningsInr });
        }).catch(() => undefined);
      }

      // Throttle Auth coin writes — every pulse used to re-render the whole app.
      const current = userRef.current;
      const nowMs = Date.now();
      if (
        current &&
        res.coins != null &&
        Math.abs(Number(current.coins ?? 0) - Number(res.coins)) > 0.001 &&
        nowMs - lastAuthCoinWriteRef.current > 8000
      ) {
        lastAuthCoinWriteRef.current = nowMs;
        setUser({ ...current, coins: res.coins });
      }

      const ringing = (res.incomingCalls ?? []).find(
        (c) => c?.id && !dismissedCallsRef.current.has(c.id),
      );
      setIncomingCall((prev) => {
        const nextId = ringing?.id ?? null;
        const prevId = prev?.id ?? null;
        if (nextId === prevId) return prev;
        return ringing ?? null;
      });

      const notes = res.notifications ?? [];
      const newestId = notes[0]?.id ?? 0;
      if (!seenNotifRef.current) {
        seenNotifRef.current = newestId;
        return;
      }
      if (newestId <= seenNotifRef.current) return;

      const fresh = notes.filter((n) => n.id > seenNotifRef.current && !n.read);
      seenNotifRef.current = newestId;
      for (const note of fresh.slice(0, 2).reverse()) {
        // Incoming calls use the full-screen popup — skip toast duplicate.
        if (note.type === 'call' || note.type === 'video_call') continue;
        showToast(note);
      }
    } catch {
      /* ignore transient poll errors */
    } finally {
      inFlightRef.current = false;
    }
  }, [setUser, showToast, token]);

  useEffect(() => {
    if (!token) {
      setStats(EMPTY_STATS);
      setIncomingCall(null);
      seenNotifRef.current = 0;
      dismissedCallsRef.current.clear();
      dismissToast();
      return;
    }

    lastEarnFetchRef.current = 0;
    setStats(EMPTY_STATS);

    let alive = true;
    const tick = () => {
      if (!alive || AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      void refreshStats();
    };
    tick();
    // Single poll drives badges + message toasts + incoming calls.
    const poll = setInterval(tick, 8000);
    const onAppState = (next: AppStateStatus) => {
      if (next === 'active') tick();
    };
    const sub = AppState.addEventListener('change', onAppState);
    if (Platform.OS === 'web') window.addEventListener('online', tick);

    return () => {
      alive = false;
      clearInterval(poll);
      sub.remove();
      if (Platform.OS === 'web') window.removeEventListener('online', tick);
    };
  }, [dismissToast, refreshStats, token]);

  const value = useMemo(
    () => ({
      unread: stats.unread,
      unreadMessages: stats.unreadMessages,
      todayEarningsInr: stats.todayEarningsInr,
      supportChat: stats.supportChat,
      incomingCall,
      toast,
      dismissToast,
      dismissIncomingCall,
      refreshStats,
    }),
    [
      dismissIncomingCall,
      dismissToast,
      incomingCall,
      refreshStats,
      stats.todayEarningsInr,
      stats.supportChat,
      stats.unread,
      stats.unreadMessages,
      toast,
    ],
  );

  return (
    <AppStatsContext.Provider value={value}>
      <UnreadMessagesContext.Provider value={stats.unreadMessages}>{children}</UnreadMessagesContext.Provider>
    </AppStatsContext.Provider>
  );
}

export function useUnreadMessages() {
  return useContext(UnreadMessagesContext);
}

export function useAppStats() {
  return useContext(AppStatsContext);
}
