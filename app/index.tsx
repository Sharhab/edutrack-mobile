import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Redirect } from "expo-router";
import { useAuth } from "@/contexts/AuthContext";

export default function Index() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <View style={styles.loading}><ActivityIndicator size="large" color="#0B6E99" /></View>;
  }
  if (!user) return <Redirect href="/(auth)/welcome" />;
  if (user.mustChangePassword) return <Redirect href="/(auth)/force-password-change" />;

  switch (user.role) {
    case "super_admin": return <Redirect href="/(super-admin)" />;
    case "school_admin": return <Redirect href="/(admin)" />;
    case "teacher": return <Redirect href="/(teacher)" />;
    case "student": return <Redirect href="/(student)" />;
    case "parent": return <Redirect href="/(parent)" />;
    default: return <Redirect href="/(auth)/sign-in" />;
  }
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F5F8FC" },
});
