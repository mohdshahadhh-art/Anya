import { useCallback, useEffect, useState } from 'react';

import { setSessionExpiredHandler } from '@/services/apiClient';
import {
  getMe,
  loginUser,
  logoutAllSessions,
  logoutUser,
  refreshSession,
  registerUser,
  verifyEmailToken,
} from '@/services/authService';
import type { BackendUserRead } from '@/types/api';

export interface AuthUrlActions {
  resetToken: string | null;
  clearResetToken: () => void;
}

export function useAuth(onNotify: (msg: string, tone?: 'info' | 'success') => void) {
  const [user, setUser] = useState<BackendUserRead | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [resetToken, setResetToken] = useState<string | null>(null);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null);
      onNotify('Your session expired. Please sign in again.');
    });
    return () => setSessionExpiredHandler(null);
  }, [onNotify]);

  // Handle ?verify_token=... / ?reset_token=... URL callbacks cleanly
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const vToken = params.get('verify_token');
    const rToken = params.get('reset_token');

    if (vToken || rToken) {
      params.delete('verify_token');
      params.delete('reset_token');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }

    if (rToken) {
      setResetToken(rToken);
    }

    if (vToken) {
      void verifyEmailToken(vToken)
        .then((res) => {
          setUser((prev) => (prev && prev.id === res.user.id ? res.user : prev));
          onNotify(res.message || 'Email verified successfully.', 'success');
        })
        .catch((err) => {
          onNotify((err as Error).message || 'Verification link is invalid or expired.');
        });
    }
  }, [onNotify]);

  // Verify active session strictly against backend (never trust cached localStorage user)
  useEffect(() => {
    const controller = new AbortController();
    const bootstrap = async () => {
      try {
        const me = await getMe(controller.signal);
        setUser(me);
      } catch {
        try {
          const refreshed = await refreshSession();
          setUser(refreshed.user);
        } catch {
          setUser(null);
        }
      } finally {
        setCheckingSession(false);
      }
    };
    void bootstrap();
    return () => controller.abort();
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const res = await loginUser({ email, password });
    setUser(res.user);
    return res;
  }, []);

  const signUp = useCallback(async (email: string, displayName: string, password: string) => {
    const res = await registerUser({ email, display_name: displayName, password });
    setUser(res.user);
    return res;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await logoutUser();
    } catch {
      // Clear local state regardless of network hiccup
    }
    setUser(null);
  }, []);

  const signOutAll = useCallback(async () => {
    await logoutAllSessions();
    setUser(null);
  }, []);

  const refreshCurrentUser = useCallback(async () => {
    const me = await getMe();
    setUser(me);
    return me;
  }, []);

  return {
    user,
    setUser,
    checkingSession,
    resetToken,
    clearResetToken: useCallback(() => setResetToken(null), []),
    signIn,
    signUp,
    signOut,
    signOutAll,
    refreshCurrentUser,
  };
}
