import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/contexts/AuthContext";
import { changePassword } from "@/services/auth";
import { sessionStorage } from "@/services/session";

export function ForcePasswordChangeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    if (!currentPassword) { setError("Enter your temporary password."); return; }
    if (newPassword.length < 8) { setError("Your new password must contain at least 8 characters."); return; }
    if (newPassword === currentPassword) { setError("Choose a new password different from the temporary password."); return; }
    if (newPassword !== confirmPassword) { setError("The password confirmation does not match."); return; }
    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Your session has ended. Sign in again.");
      await changePassword(token, { currentPassword, newPassword });
      await sessionStorage.clear();
      router.replace("/(auth)/sign-in");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to change your password.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.card}>
        <Text style={styles.brand}>EduTrack</Text>
        <Text style={styles.title}>Create your new password</Text>
        <Text style={styles.subtitle}>Your school administrator issued a temporary password. For your account security, you must change it before continuing.</Text>
        <Text style={styles.account}>{[user?.firstName, user?.lastName].filter(Boolean).join(" ") || user?.email || "Your account"}</Text>
        {!!error && <Text style={styles.error}>{error}</Text>}
        <Text style={styles.label}>Temporary / current password</Text>
        <TextInput value={currentPassword} onChangeText={setCurrentPassword} style={styles.input} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="Enter your temporary password" />
        <Text style={styles.label}>New password</Text>
        <TextInput value={newPassword} onChangeText={setNewPassword} style={styles.input} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="At least 8 characters" />
        <Text style={styles.label}>Confirm new password</Text>
        <TextInput value={confirmPassword} onChangeText={setConfirmPassword} style={styles.input} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="Repeat your new password" />
        <Pressable disabled={saving} onPress={() => void submit()} style={[styles.submit, saving && styles.disabled]}>
          {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Change password and continue</Text>}
        </Pressable>
        <Text style={styles.note}>After the password is changed, EduTrack signs you out so you can sign in with your new password.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#EAF2F7" },
  content: { flexGrow: 1, justifyContent: "center", padding: 20 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 22, borderWidth: 1, borderColor: "#DCE7EF" },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900", letterSpacing: 1 },
  title: { color: "#142B3A", fontSize: 25, fontWeight: "900", marginTop: 20 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 8 },
  account: { color: "#0B6E99", fontSize: 12, fontWeight: "900", marginTop: 14 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 17, marginBottom: 7 },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 13, color: "#1E293B", fontSize: 13 },
  submit: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 24 },
  submitText: { color: "#FFFFFF", fontWeight: "900", fontSize: 13 },
  disabled: { opacity: 0.55 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", padding: 10, borderRadius: 9, marginTop: 14, fontSize: 12 },
  note: { color: "#94A3B8", fontSize: 10, lineHeight: 16, textAlign: "center", marginTop: 16 },
});
