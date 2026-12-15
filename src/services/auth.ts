import { apiRequest } from "@/api/client";
import { USER_ROLES, type AuthenticatedUser, type UserRole } from "@/types/roles";
import { buildLoginRequest, normalizeAuthSession } from "./authPayload.mjs";

type LoginResponse = {
  token: string;
  refreshToken: string;
  user: {
    _id?: string;
    id?: string;
    schoolId?: string | null;
    studentId?: string;
    firstName?: string;
    lastName?: string;
    name?: string;
    email?: string;
    role: UserRole;
    mustChangePassword?: boolean;
  };
};

export type LoginInput =
  | { role: "student"; admissionNumber: string; password: string; tenantSlug?: string }
  | { role: "teacher"; identifier: string; password: string; tenantSlug?: string }
  | { role: "super_admin" | "school_admin" | "parent"; email: string; password: string };

export type AuthSession = {
  token: string;
  refreshToken: string;
  user: AuthenticatedUser & { mustChangePassword: boolean };
};


export async function login(input: LoginInput): Promise<AuthSession> {
  const request = buildLoginRequest(input);
  const result = await apiRequest<LoginResponse>(request.path, {
    method: request.method,
    body: request.body,
  });

  return normalizeAuthSession(result, input.role, USER_ROLES);
}

export async function getCurrentUser(token: string): Promise<AuthenticatedUser & { mustChangePassword?: boolean }> {
  const user = await apiRequest<Record<string, unknown>>("/auth/me", { token });
  const roleValue = user.role;
  if (typeof roleValue !== "string" || !USER_ROLES.includes(roleValue as UserRole)) {
    throw new Error("The server did not return a supported signed-in account role.");
  }
  const role = roleValue as UserRole;
  const userId = String(user._id ?? user.id ?? "").trim();
  if (!userId) throw new Error("The server did not return a valid signed-in account ID.");
  return {
    id: userId,
    role,
    schoolId: user.schoolId ? String(user.schoolId) : null,
    ...(user.studentId ? { studentId: String(user.studentId) } : {}),
    firstName: typeof user.firstName === "string" ? user.firstName : undefined,
    lastName: typeof user.lastName === "string" ? user.lastName : undefined,
    email: typeof user.email === "string" ? user.email : undefined,
    mustChangePassword: Boolean(user.mustChangePassword),
  };
}

export async function logout(token: string): Promise<void> { await apiRequest("/auth/logout", { method: "POST", token }); }

export type DeviceSession = { id: string; deviceId: string; deviceName: string; platform: "ios" | "android" | "unknown"; createdAt: string; lastUsedAt: string; expiresAt: string; isCurrent: boolean };
export async function listDeviceSessions(token: string): Promise<DeviceSession[]> { return apiRequest<DeviceSession[]>("/auth/devices", { token }); }
export async function revokeDeviceSession(token: string, sessionId: string): Promise<void> {
  await apiRequest(`/auth/devices/${encodeURIComponent(sessionId)}`, { method: "DELETE", token });
}
export async function changePassword(token: string, input: { currentPassword: string; newPassword: string }): Promise<void> {
  await apiRequest("/auth/change-password", { method: "POST", body: input, token });
}
