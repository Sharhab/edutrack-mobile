import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { AuthenticatedUser } from "@/types/roles";
import { getCurrentUser, login as performLogin, logout as performLogout, type AuthSession, type LoginInput } from "@/services/auth";
import { sessionStorage, subscribeToSessionInvalidation } from "@/services/session";
import { offlineRepository } from "@/database/offlineRepository";

type AuthContextValue = {
  user: (AuthenticatedUser & { mustChangePassword?: boolean }) | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  signIn: (input: LoginInput) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthContextValue["user"]>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => subscribeToSessionInvalidation(() => setUser(null)), []);

  useEffect(() => {
    let active = true;

    async function restore() {
      try {
        const token = await sessionStorage.getToken();
        if (!token) return;
        const currentUser = await getCurrentUser(token);
        if (active) setUser(currentUser);
      } catch {
        // Keep credentials during temporary network loss. Definitive refresh
        // rejection is handled by the API client and invalidates the session.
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
      await offlineRepository.clearAccountPartition({ accountId: user.id, schoolId: user.schoolId });
    }
    await sessionStorage.saveSession(session.token, session.refreshToken);
    setUser(session.user);
  }, [user]);

  const signOut = useCallback(async () => {
    const token = await sessionStorage.getToken();
    try {
      if (token) await performLogout(token);
    } finally {
      if (user) {
        await offlineRepository.clearAccountPartition({ accountId: user.id, schoolId: user.schoolId });
      }
      await sessionStorage.clear();
      setUser(null);
    }
  }, [user]);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    isLoading,
    isAuthenticated: Boolean(user),
    signIn,
    signOut,
  }), [user, isLoading, signIn, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
