export const USER_ROLES = [
  "super_admin",
  "school_admin",
  "teacher",
  "student",
  "parent",
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export type AuthenticatedUser = {
  id: string;
  role: UserRole;
  schoolId: string | null;
  studentId?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
};
