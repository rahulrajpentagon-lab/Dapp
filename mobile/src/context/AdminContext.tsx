import { reportAppFailure } from '../utils/appFailure';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Platform } from 'react-native';
import * as adminApi from '../api/admin';
import { isUnauthorized } from '../api/client';

type AdminContextValue = {
  token: string | null;
  email: string | null;
  loading: boolean;
  isSuperAdmin: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AdminContext = createContext<AdminContextValue | undefined>(undefined);

export function AdminProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(Platform.OS === 'web');

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    (async () => {
      try {
        const [t, e] = await Promise.all([adminApi.getAdminToken(), adminApi.getAdminEmail()]);
        setToken(t);
        setEmail(e);
        if (t) {
          const { admin } = await adminApi.fetchAdminIdentity();
          setIsSuperAdmin(admin.isSuperAdmin);
        }
      } catch (error) {
        if (isUnauthorized(error)) {
          await adminApi.adminLogout();
          setToken(null);
          setEmail(null);
        } else {
          reportAppFailure(error);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const login = useCallback(async (adminEmail: string, password: string) => {
    const res = await adminApi.adminLogin(adminEmail, password);
    const nextToken = (res?.token || '').trim();
    if (!nextToken) {
      throw new Error('Admin login succeeded but no token was returned.');
    }
    // Persist + set React state so RootNavigator remounts into AdminFlow immediately.
    await adminApi.getAdminToken(); // ensure storage write from verify finished
    setToken(nextToken);
    setEmail(res.admin?.email || adminEmail);
    setIsSuperAdmin(res.admin.isSuperAdmin);
    setLoading(false);
  }, []);

  const logout = useCallback(async () => {
    await adminApi.adminLogout();
    setToken(null);
    setEmail(null);
    setIsSuperAdmin(false);
  }, []);

  const value = useMemo(
    () => ({ token, email, loading, isSuperAdmin, login, logout }),
    [token, email, loading, isSuperAdmin, login, logout],
  );

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used within AdminProvider');
  return ctx;
}
