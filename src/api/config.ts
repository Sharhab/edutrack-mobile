const configuredApiUrl = process.env.EXPO_PUBLIC_API_BASE_URL;

if (!configuredApiUrl) {
  console.warn(
    "EXPO_PUBLIC_API_BASE_URL is not configured. Set it in your local .env before making API requests.",
  );
}

export const API_BASE_URL = configuredApiUrl?.replace(/\/+$/, "") ?? "";
