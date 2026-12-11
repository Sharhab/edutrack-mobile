import { Stack } from "expo-router";
import { RoleGuard } from "@/navigation/RoleGuard";

export default function StudentLayout() {
  return (
    <RoleGuard role="student">
      <Stack screenOptions={{ headerShown: false }} />
    </RoleGuard>
  );
}
