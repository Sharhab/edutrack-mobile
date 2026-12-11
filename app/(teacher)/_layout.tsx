import { Stack } from "expo-router";
import { RoleGuard } from "@/navigation/RoleGuard";

export default function TeacherLayout() {
  return (
    <RoleGuard role="teacher">
      <Stack screenOptions={{ headerShown: false }} />
    </RoleGuard>
  );
}
