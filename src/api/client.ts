import { API_BASE_URL } from "./config";

type ApiEnvelope<T> = {
  success?: boolean;
  message?: string;
  data?: T;
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    token?: string | null;
  } = {},
): Promise<T> {
  if (!API_BASE_URL) {
    throw new ApiError("API URL is not configured. Set EXPO_PUBLIC_API_BASE_URL.", 0);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? "GET",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T> & {
    message?: string;
  };

  if (!response.ok || payload.success === false) {
    throw new ApiError(payload.message ?? `Request failed (${response.status})`, response.status);
  }

  return (payload.data ?? payload) as T;
}
