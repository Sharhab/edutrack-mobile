export function buildStudentLoginPayload(input: {
  admissionNumber: string;
  password: string;
  tenantSlug?: string;
}): { admissionNumber: string; password: string; tenantSlug?: string };

export function buildTeacherLoginPayload(input: {
  identifier: string;
  password: string;
  tenantSlug?: string;
}): { identifier: string; password: string; tenantSlug?: string };

export function buildEmailLoginPayload(input: {
  email: string;
  password: string;
}): { identifier: string; password: string };

export function buildLoginRequest(input:
  | { role: "student"; admissionNumber: string; password: string; tenantSlug?: string }
  | { role: "teacher"; identifier: string; password: string; tenantSlug?: string }
  | { role: "super_admin" | "school_admin" | "parent"; email: string; password: string }
): {
  path: "/auth/student-login" | "/auth/login";
  method: "POST";
  body: Record<string, string>;
};

export function normalizeAuthSession(
  result: {
    token?: string;
    refreshToken?: string;
    user?: {
      id?: string;
      _id?: string;
      schoolId?: string | null;
      studentId?: string;
      firstName?: string;
      lastName?: string;
      email?: string;
      role?: "super_admin" | "school_admin" | "teacher" | "student" | "parent";
      mustChangePassword?: boolean;
    };
  },
  expectedRole: string,
  allowedRoles: readonly string[],
): {
  token: string;
  refreshToken: string;
  user: {
    id: string;
    role: "super_admin" | "school_admin" | "teacher" | "student" | "parent";
    schoolId: string | null;
    studentId?: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    mustChangePassword: boolean;
  };
};
