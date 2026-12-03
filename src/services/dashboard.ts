import { apiRequest } from "@/api/client";
import type { UserRole } from "@/types/roles";

export type DashboardPayload = Record<string, unknown>;

const dashboardPaths: Record<UserRole, string> = {
  school_admin: "/dashboard/school-admin",
  teacher: "/dashboard/teacher",
  student: "/student-portal/me",
  parent: "/parent/dashboard",
  super_admin: "/super-admin/dashboard",
};

export function fetchRoleDashboard(role: UserRole, token: string) {
  return apiRequest<DashboardPayload>(dashboardPaths[role], { token });
}
