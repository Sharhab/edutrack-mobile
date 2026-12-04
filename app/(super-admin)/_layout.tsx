import { Stack } from "expo-router";
import { RoleGuard } from "@/navigation/RoleGuard";

export default function SuperAdminLayout() {
  return (
    <RoleGuard role="super_admin">
      <Stack />
    </RoleGuard>
  );
}
