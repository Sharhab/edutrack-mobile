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
