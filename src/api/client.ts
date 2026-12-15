import { API_BASE_URL } from "./config";
import { fetch as expoFetch } from "expo/fetch";
import { sessionStorage } from "@/services/session";
import { getMobileDeviceHeaders } from "@/services/device";
import { offlineRepository } from "@/database/offlineRepository";

type ApiEnvelope<T> = {
  success?: boolean;
  message?: string;
  code?: string;
  data?: T;
};

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  token?: string | null;
  bypassCache?: boolean;
};

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}


const CACHEABLE_GET_PATHS = new Set([
  "/classes",
  "/subjects",
  "/sessions",
  "/terms",
  "/announcements",
  "/student-portal/classes",
  "/settings/school-profile/branding",
]);

function isCacheableGet(path: string, method: RequestOptions["method"]) {
  return (method ?? "GET") === "GET" && CACHEABLE_GET_PATHS.has(path.split("?")[0]);
}

async function getOfflineCache<T>(path: string): Promise<T | null> {
  try {
    const user = await sessionStorage.getUserSnapshot<{ id?: string; schoolId?: string | null }>();
    if (!user?.id) return null;
    const cached = await offlineRepository.getCache<T>(
      { accountId: user.id, schoolId: user.schoolId },
      "api-read",
      path,
      { allowStale: true },
    );
    return cached?.value ?? null;
  } catch {
    return null;
  }
}

async function saveOfflineCache(path: string, value: unknown) {
  try {
    const user = await sessionStorage.getUserSnapshot<{ id?: string; schoolId?: string | null }>();
    if (!user?.id) return;
    await offlineRepository.putCache(
      { accountId: user.id, schoolId: user.schoolId },
      "api-read",
      path,
      value,
      6 * 60 * 60 * 1000,
    );
  } catch {
    // A cache write must never fail an otherwise successful API request.
  }
}

let refreshInFlight: {
  refreshToken: string;
  promise: Promise<string | null>;
} | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = await sessionStorage.getRefreshToken();
  if (!refreshToken || !API_BASE_URL) return null;

  if (refreshInFlight?.refreshToken === refreshToken) {
    return refreshInFlight.promise;
  }

  const promise = (async (): Promise<string | null> => {
    const isCurrentRefreshToken = async () =>
      (await sessionStorage.getRefreshToken()) === refreshToken;

    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          ...(await getMobileDeviceHeaders()),
        },
        body: JSON.stringify({ refreshToken }),
      });
      const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<{
        token?: string;
        refreshToken?: string;
      }>;
      const nextAccess = payload.data?.token;
      const nextRefresh = payload.data?.refreshToken;

      if ([400, 401, 403].includes(response.status)) {
        // Do not let an old in-flight refresh clear a newly signed-in account.
        if (await isCurrentRefreshToken()) await sessionStorage.clear();
        return null;
      }
      if (!response.ok || !nextAccess?.trim() || !nextRefresh?.trim()) {
        // Server errors or malformed responses are temporary; retain credentials.
        return null;
      }

      // Logout/account switching may have happened while the request was in flight.
      if (!(await isCurrentRefreshToken())) return null;

      await sessionStorage.saveSession(nextAccess, nextRefresh);
      return nextAccess;
    } catch {
      // Keep credentials during temporary network loss so a later request can retry.
      return null;
    }
  })();

  const entry = { refreshToken, promise };
  refreshInFlight = entry;
  try {
    return await promise;
  } finally {
    if (refreshInFlight === entry) refreshInFlight = null;
  }
}

async function send<T>(path: string, options: RequestOptions, token: string | null) {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? "GET",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(await getMobileDeviceHeaders()),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch {
    throw new ApiError("Network unavailable. Connect to the internet and try again.", 0);
  }
  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
  return { response, payload };
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (!API_BASE_URL) {
    throw new ApiError("API URL is not configured. Set EXPO_PUBLIC_API_BASE_URL.", 0);
  }

  const initialToken = options.token ?? null;
  const cacheable = Boolean(initialToken && !options.bypassCache && isCacheableGet(path, options.method));
  let response: Response;
  let payload: ApiEnvelope<T>;

  try {
    ({ response, payload } = await send<T>(path, options, initialToken));
  } catch (cause) {
    if (cacheable) {
      const cached = await getOfflineCache<T>(path);
      if (cached !== null) return cached;
    }
    throw new ApiError(cause instanceof Error ? cause.message : "Network unavailable.", 0);
  }

  const isAuthEndpoint = path === "/auth/refresh"
    || path === "/auth/login"
    || path === "/auth/student-login";
  if (response.status === 401 && initialToken && !isAuthEndpoint) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      try {
        ({ response, payload } = await send<T>(path, options, nextToken));
      } catch {
        if (cacheable) {
          const cached = await getOfflineCache<T>(path);
          if (cached !== null) return cached;
        }
        throw new ApiError("Network unavailable after refreshing your session.", 0);
      }
    } else if (await sessionStorage.getRefreshToken()) {
      // Refresh was temporarily unreachable; keep the cached offline identity.
      if (cacheable) {
        const cached = await getOfflineCache<T>(path);
        if (cached !== null) return cached;
      }
      throw new ApiError("Network unavailable while refreshing your session.", 0);
    }
  }

  if (response.status >= 500 && cacheable) {
    const cached = await getOfflineCache<T>(path);
    if (cached !== null) return cached;
  }

  if (!response.ok || payload.success === false) {
    throw new ApiError(payload.message ?? `Request failed (${response.status})`, response.status, payload.code);
  }

  const data = (payload.data ?? payload) as T;
  if (cacheable) await saveOfflineCache(path, data);
  return data;
}

export async function apiUpload<T>(
  path: string,
  body: FormData,
  token: string,
): Promise<T> {
  if (!API_BASE_URL) {
    throw new ApiError("API URL is not configured. Set EXPO_PUBLIC_API_BASE_URL.", 0);
  }

  const sendUpload = async (accessToken: string) => {
    const response = await expoFetch(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        ...(await getMobileDeviceHeaders()),
        Authorization: `Bearer ${accessToken}`,
      },
      body,
    });
    const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
    return { response, payload };
  };

  let { response, payload } = await sendUpload(token);
  if (response.status === 401) {
    const nextToken = await refreshAccessToken();
    if (nextToken) ({ response, payload } = await sendUpload(nextToken));
  }
  if (!response.ok || payload.success === false) {
    throw new ApiError(payload.message ?? `Upload failed (${response.status})`, response.status);
  }
  return (payload.data ?? payload) as T;
}

export async function apiPublicUpload<T>(path: string, body: FormData): Promise<T> {
  if (!API_BASE_URL) {
    throw new ApiError("API URL is not configured. Set EXPO_PUBLIC_API_BASE_URL.", 0);
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        ...(await getMobileDeviceHeaders()),
      },
      body,
    });
  } catch (cause) {
    throw new ApiError(cause instanceof Error ? cause.message : "Network unavailable.", 0);
  }
  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!response.ok || payload.success === false) {
    throw new ApiError(payload.message ?? `Request failed (${response.status})`, response.status);
  }
  return (payload.data ?? payload) as T;
}
