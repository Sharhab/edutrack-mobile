import * as SecureStore from "expo-secure-store";

const ACCESS_TOKEN_KEY = "edutrack.access-token";

export const sessionStorage = {
  getToken: () => SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
  saveToken: (token: string) => SecureStore.setItemAsync(ACCESS_TOKEN_KEY, token),
  clear: () => SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
};
