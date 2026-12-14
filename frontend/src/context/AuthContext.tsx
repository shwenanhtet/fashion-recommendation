import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  apiFetch,
  apiJson,
  clearStoredAuthToken,
  setStoredAuthToken,
  setUnauthorizedHandler,
} from '../api/client';
import type { AdminUser, AuthResponse, SessionResponse } from '../types/api';

interface AuthContextValue {
  user: AdminUser | null;
  isChecking: boolean;
  login: (username: string, password: string) => Promise<AdminUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<AdminUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [isChecking, setIsChecking] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiFetch<SessionResponse>('/api/auth/session', {
        skipUnauthorizedRedirect: true,
      });
      const currentUser = data.authenticated && data.user ? data.user : null;
      if (!currentUser) {
        clearStoredAuthToken();
      }
      setUser(currentUser);
      return currentUser;
    } catch {
      setUser(null);
      return null;
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearStoredAuthToken();
      setUser(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(async (username: string, password: string) => {
    const response = await apiJson<AuthResponse>(
      '/api/auth/login',
      'POST',
      { username, password },
      { skipUnauthorizedRedirect: true },
    );
    if (response.access_token) {
      setStoredAuthToken(response.access_token);
    }
    setUser(response.user);
    return response.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiJson<{ message: string }>('/api/auth/logout', 'POST', undefined, {
        skipUnauthorizedRedirect: true,
      });
    } finally {
      clearStoredAuthToken();
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isChecking,
      login,
      logout,
      refreshSession,
    }),
    [user, isChecking, login, logout, refreshSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
