import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, setCsrfToken } from './api';
import type { AuthUser } from './types';

interface LoginInput {
  username: string;
  password: string;
  remember: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  login: (input: LoginInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<unknown>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface MeResponse {
  user: AuthUser | null;
  csrfToken: string | null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const data = await api<MeResponse>('/auth/me');
      setCsrfToken(data.csrfToken);
      return data.user;
    },
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    const onUnauthorized = () => {
      setCsrfToken(null);
      queryClient.setQueryData(['me'], null);
    };
    window.addEventListener('bl-unauthorized', onUnauthorized);
    return () => window.removeEventListener('bl-unauthorized', onUnauthorized);
  }, [queryClient]);

  const login = useCallback(
    async (input: LoginInput) => {
      const data = await api<{ user: AuthUser; csrfToken: string }>('/auth/login', {
        method: 'POST',
        body: input,
      });
      setCsrfToken(data.csrfToken);
      queryClient.setQueryData(['me'], data.user);
      return data.user;
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await api<void>('/auth/logout', { method: 'POST' });
    } catch {
      // The local session state is cleared even when the server call fails.
    } finally {
      setCsrfToken(null);
      // Clear private data, but keep the auth query itself so the observer updates.
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
      queryClient.setQueryData(['me'], null);
    }
  }, [queryClient]);

  const refresh = useCallback(() => meQuery.refetch(), [meQuery]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: meQuery.data ?? null,
      isLoading: meQuery.isPending,
      login,
      logout,
      refresh,
    }),
    [meQuery.data, meQuery.isPending, login, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
