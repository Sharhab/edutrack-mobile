import * as SecureStore from "expo-secure-store";

const ACCESS_TOKEN_KEY = "edutrack.access-token";
const REFRESH_TOKEN_KEY = "edutrack.refresh-token";

export const sessionStorage = {
  getToken: () => SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
  getRefreshToken: () => SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
  saveSession: async (accessToken: string, refreshToken: string) => {
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken);
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
  },
  saveToken: (token: string) => SecureStore.setItemAsync(ACCESS_TOKEN_KEY, token),
  clear: async () => {
    await Promise.all([
      SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    ]);
  },
};
