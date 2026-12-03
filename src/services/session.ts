import * as SecureStore from "expo-secure-store";

const ACCESS_TOKEN_KEY = "edutrack.access-token";
const REFRESH_TOKEN_KEY = "edutrack.refresh-token";
const USER_SNAPSHOT_KEY = "edutrack.user-snapshot";
const invalidationListeners = new Set<() => void>();

export function subscribeToSessionInvalidation(listener: () => void) {
  invalidationListeners.add(listener);
  return () => invalidationListeners.delete(listener);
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
    ]);
    invalidationListeners.forEach((listener) => listener());
  },
};
