'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { AuthTokenResponse, AuthUser, Role } from '@edumanage/shared';
import {
  apiFetch,
  refreshAccessToken,
  setAccessToken,
} from './api-client';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  applySession: (session: AuthTokenResponse) => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function getRoleHomePath(role: Role): string {
  switch (role) {
    case 'ADMIN':
      return '/admin';
    case 'TEACHER':
      return '/teacher';
    case 'ACCOUNTANT':
      return '/accountant';
    case 'PARENT':
      return '/parent';
  }
}

export function AuthProvider({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    refreshAccessToken()
      .then((session) => {
        if (active) {
          setUser(session?.user ?? null);
        }
      })
      .catch(() => {
        if (active) {
          setUser(null);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const applySession = useCallback((session: AuthTokenResponse) => {
    setAccessToken(session.accessToken);
    setUser(session.user);
  }, []);

  const refreshUser = useCallback(async () => {
    const me = await apiFetch<AuthUser>('/auth/me');
    setUser(me);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST', skipAuthRefresh: true });
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({ user, loading, applySession, refreshUser, logout }),
    [user, loading, applySession, refreshUser, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
