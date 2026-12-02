import { StyleSheet, Text, View } from "react-native";

export default function SignInScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Sign in</Text>
      <Text style={styles.note}>Authentication flows for each EduTrack role will be added in the next implementation step.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "#FFFFFF" },
  title: { color: "#0F172A", fontSize: 28, fontWeight: "800", marginBottom: 12 },
  note: { color: "#475569", fontSize: 15, lineHeight: 23 },
});
