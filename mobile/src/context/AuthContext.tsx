import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import * as authApi from '../api/auth';
import { getToken, isUnauthorized, onMemberSessionExpired, setToken } from '../api/client';
import { prefetchInitialDiscover } from '../api/discover';
import { requestOpenLogin } from '../navigation/authEntry';
import { clearPushTokenOnServer, registerPushTokenWithServer } from '../notifications/push';
import type { UserProfile } from '../types';

type AuthContextValue = {
  token: string | null;
  user: UserProfile | null;
  loading: boolean;
  login: (email: string, code: string) => Promise<{ registrationComplete: boolean }>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  setUser: (user: UserProfile | null) => void;
  setSession: (token: string, user: UserProfile) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setTokenState] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (prefetchHome = false) => {
    const stored = await getToken();
    if (!stored) {
      setTokenState(null);
      setUser(null);
      return;
    }
    let lastCause: unknown = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const identity = authApi.fetchMe(stored);
        if (prefetchHome && attempt === 1) prefetchInitialDiscover(stored);
        const { user: me } = await identity;
        if (await getToken() !== stored) return;
        setTokenState(stored);
        setUser(me);
        return;
      } catch (cause) {
        lastCause = cause;
        if (await getToken() !== stored) return;
        if (attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, 350 * attempt));
        }
      }
    }
    if (await getToken() !== stored) {
      return;
    }

    // Boot/profile refresh must never trap the user behind the global modal.
    // 401 already clears the session via handleMemberUnauthorized.
    // Network/5xx: keep the token so Retry can remount and try again quietly.
    if (isUnauthorized(lastCause)) {
      setTokenState(null);
      setUser(null);
      return;
    }
    setTokenState(stored);
  }, []);

  useEffect(() => {
    const unsubscribe = onMemberSessionExpired(() => {
      requestOpenLogin();
      setTokenState(null);
      setUser(null);
    });
    (async () => {
      try {
        await refresh(true);
      } finally {
        setLoading(false);
      }
    })();
    return unsubscribe;
  }, [refresh]);

  // Presence heartbeat: only for completed profiles while the app is foregrounded.
  useEffect(() => {
    if (!token || !user?.registrationComplete) return;

    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const ping = async () => {
      if (cancelled || AppState.currentState !== 'active') return;
      try {
        await authApi.pingPresence();
      } catch {
        // Ignore network blips; next tick or API call will refresh presence.
      }
    };

    const start = () => {
      void ping();
      if (timer) clearInterval(timer);
      timer = setInterval(() => {
        void ping();
      }, 60_000);
    };

    const stop = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    const onAppState = (next: AppStateStatus) => {
      if (next === 'active') start();
      else stop();
    };

    start();
    const sub = AppState.addEventListener('change', onAppState);

    return () => {
      cancelled = true;
      stop();
      sub.remove();
    };
  }, [token, user?.registrationComplete]);

  // Closed-app call/message alerts via Expo push (never crash the UI if native push fails).
  useEffect(() => {
    if (!token || !user?.registrationComplete) return;
    const register = () => registerPushTokenWithServer(token);
    register();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') register();
    });
    return () => sub.remove();
  }, [token, user?.registrationComplete]);

  const setSession = useCallback(async (nextToken: string, nextUser: UserProfile) => {
    await setToken(nextToken);
    if (await getToken() !== nextToken) return;
    if (nextUser.registrationComplete) prefetchInitialDiscover(nextToken);
    setTokenState(nextToken);
    setUser(nextUser);
  }, []);

  const login = useCallback(
    async (email: string, code: string) => {
      const res = await authApi.verifyOtp(email, code);
      await setSession(res.token, res.user);
      return { registrationComplete: res.registrationComplete };
    },
    [setSession],
  );

  const logout = useCallback(async () => {
    const session = await getToken();
    try {
      if (session) {
        await clearPushTokenOnServer(session);
        await authApi.logout(session);
      }
    } catch {
      // Stale/invalid tokens often return Unauthenticated — still clear local session.
    } finally {
      if (await getToken() === session) {
        await setToken(null);
        if (!(await getToken())) {
          setTokenState(null);
          setUser(null);
        }
      }
    }
  }, []);

  const value = useMemo(
    () => ({ token, user, loading, login, logout, refresh, setUser, setSession }),
    [token, user, loading, login, logout, refresh, setSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
