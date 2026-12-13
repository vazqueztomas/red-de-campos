'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiError, api } from '@/lib/api';
import { clearCachedMe, clearOfflineData, readCachedMe, writeCachedMe } from '@/lib/offline';

/** Forma mínima de `GET /me` que usa la base; las pantallas de 8.2 pueden ampliarla. */
export interface MeUser {
  id: string;
  email: string;
  nombre: string;
  isAdmin: boolean;
  emailVerifiedAt?: string | null;
  [key: string]: unknown;
}

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  status: AuthStatus;
  user: MeUser | null;
  /** Vuelve a pedir `/me` (tras login, logout o PATCH /me). */
  refresh: () => Promise<void>;
  /** Limpia el usuario local (tras logout). */
  clear: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ status: AuthStatus; user: MeUser | null }>({
    status: 'loading',
    user: null,
  });

  const refresh = useCallback(async () => {
    try {
      const raw = await api<{ user?: MeUser } & Partial<MeUser>>('/me');
      const user = (raw.user ?? raw) as MeUser;
      writeCachedMe(user);
      setState({ status: 'authenticated', user });
    } catch (e) {
      // 401 = sin sesión. Un error de red offline no debe tirar al usuario al login.
      if (e instanceof ApiError && e.status === 401) {
        // Sesión vencida: no se deja nada local del usuario anterior (fichas ni outbox).
        void clearOfflineData().catch(() => undefined);
        setState({ status: 'anonymous', user: null });
      } else {
        // Arranque sin conexión: se sigue con el último usuario conocido (si hubo sesión).
        const cached = readCachedMe<MeUser>();
        setState((s) =>
          s.status !== 'loading'
            ? s
            : cached
              ? { status: 'authenticated', user: cached }
              : { status: 'anonymous', user: null },
        );
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      refresh,
      clear: () => {
        clearCachedMe();
        setState({ status: 'anonymous', user: null });
      },
    }),
    [state, refresh],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}
