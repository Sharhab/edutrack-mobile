import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/contexts/AuthContext";

export default function DashboardPlaceholder() {
  const { user, signOut } = useAuth();
  return (
    <View style={styles.page}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>School Admin Dashboard</Text>
      <Text style={styles.description}>Your school admin mobile workspace will be implemented in the next feature milestone.</Text>
      <Text style={styles.account}>{user?.firstName ? `Signed in as ${user.firstName}` : "Signed in"}</Text>
      <Pressable onPress={() => void signOut()} style={styles.button}><Text style={styles.buttonText}>Sign out</Text></Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "#F5F8FC" },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "800" },
  title: { color: "#0F172A", fontSize: 28, fontWeight: "800", marginTop: 14 },
  description: { color: "#64748B", fontSize: 15, lineHeight: 23, marginTop: 10 },
  account: { color: "#334155", marginTop: 24 },
  button: { backgroundColor: "#0B6E99", padding: 15, borderRadius: 12, alignItems: "center", marginTop: 18 },
  buttonText: { color: "#FFFFFF", fontWeight: "700" },
});
