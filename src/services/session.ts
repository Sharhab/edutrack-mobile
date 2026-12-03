import * as SecureStore from "expo-secure-store";

const ACCESS_TOKEN_KEY = "edutrack.access-token";
const REFRESH_TOKEN_KEY = "edutrack.refresh-token";
const USER_SNAPSHOT_KEY = "edutrack.user-snapshot";
const PENDING_PAYMENT_KEY = "edutrack.pending-payment";
const PENDING_ONBOARDING_KEY = "edutrack.pending-onboarding";
const invalidationListeners = new Set<() => void>();

export function subscribeToSessionInvalidation(listener: () => void) {
  invalidationListeners.add(listener);
  return () => { invalidationListeners.delete(listener); };
}

export const sessionStorage = {
  getToken: () => SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
  getRefreshToken: () => SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
  getUserSnapshot: async <T,>(): Promise<T | null> => {
    const value = await SecureStore.getItemAsync(USER_SNAPSHOT_KEY);
    if (!value) return null;
    try { return JSON.parse(value) as T; } catch { return null; }
  },
  saveUserSnapshot: (user: unknown) =>
    SecureStore.setItemAsync(USER_SNAPSHOT_KEY, JSON.stringify(user)),
  getPendingPayment: async (): Promise<{ reference: string; invoiceId: string } | null> => {
    const value = await SecureStore.getItemAsync(PENDING_PAYMENT_KEY);
    if (!value) return null;
    try { return JSON.parse(value) as { reference: string; invoiceId: string }; } catch { return null; }
  },
  savePendingPayment: (reference: string, invoiceId: string) =>
    SecureStore.setItemAsync(PENDING_PAYMENT_KEY, JSON.stringify({ reference, invoiceId })),
  clearPendingPayment: () => SecureStore.deleteItemAsync(PENDING_PAYMENT_KEY),
  savePendingOnboarding: (reference: string, slug: string) => SecureStore.setItemAsync(PENDING_ONBOARDING_KEY, JSON.stringify({ reference, slug })),
  getPendingOnboarding: async (): Promise<{ reference: string; slug: string } | null> => {
    const value = await SecureStore.getItemAsync(PENDING_ONBOARDING_KEY);
    if (!value) return null;
    try { return JSON.parse(value) as { reference: string; slug: string }; } catch { return null; }
  },
  clearPendingOnboarding: () => SecureStore.deleteItemAsync(PENDING_ONBOARDING_KEY),
  saveSession: async (accessToken: string, refreshToken: string) => {
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken);
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
  },
  saveToken: (token: string) => SecureStore.setItemAsync(ACCESS_TOKEN_KEY, token),
  clear: async () => {
    await Promise.all([
      SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
      SecureStore.deleteItemAsync(USER_SNAPSHOT_KEY),
      SecureStore.deleteItemAsync(PENDING_PAYMENT_KEY),
      SecureStore.deleteItemAsync(PENDING_ONBOARDING_KEY),
    ]);
    invalidationListeners.forEach((listener) => listener());
  },
};
