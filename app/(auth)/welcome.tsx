import { Link } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

export default function WelcomeScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.subtitle}>School management, wherever you are.</Text>
      <Link href="/(auth)/sign-in" style={styles.link}>Continue to sign in</Link>
      <Link href="/(auth)/onboarding" style={styles.register}>Register a school</Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: "#F5F8FC" },
  brand: { color: "#0B6E99", fontSize: 34, fontWeight: "800" },
  subtitle: { color: "#475569", fontSize: 16, marginTop: 10, marginBottom: 28, textAlign: "center" },
  register: { color: "#0B6E99", marginTop: 16, padding: 12, fontWeight: "800" },
  link: { color: "#FFFFFF", backgroundColor: "#0B6E99", paddingHorizontal: 22, paddingVertical: 14, borderRadius: 12, overflow: "hidden", fontWeight: "700" },
});
