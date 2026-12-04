import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AuthenticatedUser } from "@/types/roles";
import { ApiError } from "@/api/client";
import { getCurrentUser, login as performLogin, logout as performLogout, type AuthSession, type LoginInput } from "@/services/auth";
import { sessionStorage, subscribeToSessionInvalidation } from "@/services/session";
import { offlineRepository } from "@/database/offlineRepository";
import { disablePushNotifications } from "@/services/pushNotifications";

type AuthContextValue = {
  user: (AuthenticatedUser & { mustChangePassword?: boolean }) | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isOfflineSession: boolean;
  signIn: (input: LoginInput) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthContextValue["user"]>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isOfflineSession, setIsOfflineSession] = useState(false);
  const userRef = useRef<AuthContextValue["user"]>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    const unsubscribe = subscribeToSessionInvalidation(() => {
      const previous = userRef.current;
      if (previous) {
        void offlineRepository.clearAccountPartition({
          accountId: previous.id,
          schoolId: previous.schoolId,
        });
      }
      setUser(null);
      setIsOfflineSession(false);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function restore() {
      try {
        const token = await sessionStorage.getToken();
        const refreshToken = await sessionStorage.getRefreshToken();
        if (!token || !refreshToken) return;

        try {
          const currentUser = await getCurrentUser(token);
          if (active) {
            setUser(currentUser);
            setIsOfflineSession(false);
            await sessionStorage.saveUserSnapshot(currentUser);
          }
        } catch (error) {
          const isNetworkFailure = error instanceof ApiError
            && (error.status === 0 || error.status >= 500);
          if (isNetworkFailure) {
            const cachedUser = await sessionStorage.getUserSnapshot<AuthenticatedUser>();
            if (active && cachedUser?.id && cachedUser.role) {
              setUser(cachedUser);
              setIsOfflineSession(true);
            }
          }
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void restore();
    return () => { active = false; };
  }, []);

  const signIn = useCallback(async (input: LoginInput) => {
    const session: AuthSession = await performLogin(input);
    if (user && (user.id !== session.user.id || user.schoolId !== session.user.schoolId)) {
      const previousToken = await sessionStorage.getToken();
      if (previousToken) await disablePushNotifications(previousToken).catch(() => {});
      await offlineRepository.clearAccountPartition({ accountId: user.id, schoolId: user.schoolId });
      await sessionStorage.clearPendingPayment();
    }
    await sessionStorage.saveSession(session.token, session.refreshToken);
    await sessionStorage.saveUserSnapshot(session.user);
    setUser(session.user);
    setIsOfflineSession(false);
  }, [user]);

  const signOut = useCallback(async () => {
    const token = await sessionStorage.getToken();
    try {
      if (token) {
        await disablePushNotifications(token).catch(() => {});
        await performLogout(token);
      }
    } finally {
      if (user) {
        await offlineRepository.clearAccountPartition({ accountId: user.id, schoolId: user.schoolId });
      }
      await sessionStorage.clear();
      setUser(null);
      setIsOfflineSession(false);
    }
  }, [user]);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    isLoading,
    isAuthenticated: Boolean(user),
    isOfflineSession,
    signIn,
    signOut,
  }), [user, isLoading, isOfflineSession, signIn, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
