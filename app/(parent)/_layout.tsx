import { Stack } from "expo-router";
import { RoleGuard } from "@/navigation/RoleGuard";

export default function ParentLayout() {
  return (
    <RoleGuard role="parent">
      <Stack screenOptions={{ headerShown: false }} />
    </RoleGuard>
  );
}
