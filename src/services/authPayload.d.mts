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
