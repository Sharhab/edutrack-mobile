import { apiRequest } from "@/api/client";
import { USER_ROLES, type AuthenticatedUser, type UserRole } from "@/types/roles";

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
  | { role: "student"; tenantSlug: string; admissionNumber: string; password: string }
  | { role: "teacher"; tenantSlug: string; employeeId: string; password: string }
  | { role: "super_admin" | "school_admin" | "parent"; email: string; password: string };

export type AuthSession = {
  token: string;
  refreshToken: string;
  user: AuthenticatedUser & { mustChangePassword: boolean };
};

function normalizeSession(result: LoginResponse): AuthSession {
  if (!result?.token?.trim() || !result.refreshToken?.trim()) {
    throw new Error("The server returned an incomplete mobile session. Please update the EduTrack API and try again.");
  }
  if (!result.user?.role || !USER_ROLES.includes(result.user.role)) {
    throw new Error("The server returned an unsupported account role. Sign in again or contact your school administrator.");
  }
  const userId = String(result.user.id ?? result.user._id ?? "").trim();
  if (!userId) {
    throw new Error("The server returned a session without a valid account ID.");
  }

  return {
    token: result.token,
    refreshToken: result.refreshToken,
    user: {
      id: userId,
      role: result.user.role,
      schoolId: result.user.schoolId ? String(result.user.schoolId) : null,
      ...(result.user.studentId ? { studentId: String(result.user.studentId) } : {}),
      firstName: result.user.firstName,
      lastName: result.user.lastName,
      email: result.user.email,
      mustChangePassword: Boolean(result.user.mustChangePassword),
    },
  };
}

export async function login(input: LoginInput): Promise<AuthSession> {
  let result: LoginResponse;

  if (input.role === "student") {
    result = await apiRequest<LoginResponse>("/auth/student-login", {
      method: "POST",
      body: {
        tenantSlug: input.tenantSlug.trim(),
        admissionNumber: input.admissionNumber.trim(),
        password: input.password,
      },
    });
  } else if (input.role === "teacher") {
    result = await apiRequest<LoginResponse>("/auth/login", {
      method: "POST",
      body: {
        identifier: input.employeeId.trim(),
        tenantSlug: input.tenantSlug.trim(),
        password: input.password,
      },
    });
  } else {
    result = await apiRequest<LoginResponse>("/auth/login", {
      method: "POST",
      body: { identifier: input.email.trim().toLowerCase(), password: input.password },
    });
  }

  if (input.role !== "student" && result.user?.role !== input.role) {
    throw new Error("These credentials belong to a different account type. Choose the correct role and try again.");
  }
  if (input.role === "student" && result.user?.role !== "student") {
    throw new Error("These credentials belong to a different account type. Choose the correct role and try again.");
  }

  return normalizeSession(result);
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

export async function logout(token: string): Promise<void> {
  await apiRequest("/auth/logout", { method: "POST", token });
}

export type DeviceSession = {
  id: string;
  deviceId: string;
  deviceName: string;
  platform: "ios" | "android" | "unknown";
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  isCurrent: boolean;
};

export async function listDeviceSessions(token: string): Promise<DeviceSession[]> {
  return apiRequest<DeviceSession[]>("/auth/devices", { token });
}

export async function revokeDeviceSession(token: string, sessionId: string): Promise<void> {
  await apiRequest(`/auth/devices/${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
    token,
  });
}

export async function changePassword(
  token: string,
  input: { currentPassword: string; newPassword: string },
): Promise<void> {
  await apiRequest("/auth/change-password", {
    method: "POST",
    body: input,
    token,
  });
}
