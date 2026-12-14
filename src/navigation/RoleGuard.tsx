import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Redirect } from "expo-router";
import { useAuth } from "@/contexts/AuthContext";
import type { UserRole } from "@/types/roles";

const roleHomeRoutes: Record<UserRole, string> = {
  school_admin: "/(admin)",
  teacher: "/(teacher)",
  student: "/(student)",
  parent: "/(parent)",
  super_admin: "/(super-admin)",
};

export function RoleGuard({ role, children }: { role: UserRole; children: ReactNode }) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <View style={styles.loading}><ActivityIndicator size="large" color="#0B6E99" /></View>;
  }

  if (!user) return <Redirect href="/(auth)/sign-in" />;
  if (user.role !== role) {
    return <Redirect href={roleHomeRoutes[user.role] ?? "/(auth)/sign-in"} />;
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB" },
});
