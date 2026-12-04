import { Stack } from "expo-router";
import { RoleGuard } from "@/navigation/RoleGuard";

export default function AdminLayout() {
  return (
    <RoleGuard role="school_admin">
      <Stack />
    </RoleGuard>
  );
}
