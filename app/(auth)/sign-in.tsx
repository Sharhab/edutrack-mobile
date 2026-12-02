import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/contexts/AuthContext";
import type { UserRole } from "@/types/roles";

const roles: { value: UserRole; label: string }[] = [
  { value: "school_admin", label: "School Admin" },
  { value: "teacher", label: "Teacher" },
  { value: "student", label: "Student" },
  { value: "parent", label: "Parent" },
  { value: "super_admin", label: "Super Admin" },
];

export default function SignInScreen() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [role, setRole] = useState<UserRole>("school_admin");
  const [tenantSlug, setTenantSlug] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSignIn() {
    setError("");
    if (!password.trim() || !identifier.trim()) {
      setError("Enter your login details.");
      return;
    }
    if ((role === "teacher" || role === "student") && !tenantSlug.trim()) {
      setError("Enter your school's portal slug.");
      return;
    }

    setSubmitting(true);
    try {
      if (role === "student") {
        await signIn({ role, tenantSlug, admissionNumber: identifier, password });
      } else if (role === "teacher") {
        await signIn({ role, tenantSlug, employeeId: identifier, password });
      } else {
        await signIn({ role, email: identifier, password });
      }
      router.replace("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to sign in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const needsSchool = role === "teacher" || role === "student";
  const identifierLabel = role === "student" ? "Admission number" : role === "teacher" ? "Employee ID" : "Email address";

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <Text style={styles.brand}>EduTrack</Text>
        <Text style={styles.heading}>Welcome back</Text>
        <Text style={styles.subheading}>Sign in to your school account</Text>
      </View>

      <Text style={styles.label}>Choose your account type</Text>
      <View style={styles.roles}>
        {roles.map((item) => (
          <Pressable key={item.value} onPress={() => { setRole(item.value); setError(""); }} style={[styles.role, role === item.value && styles.roleSelected]}>
            <Text style={[styles.roleText, role === item.value && styles.roleTextSelected]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>

      {needsSchool && (
        <>
          <Text style={styles.label}>School portal slug</Text>
          <TextInput value={tenantSlug} onChangeText={setTenantSlug} autoCapitalize="none" autoCorrect={false} placeholder="e.g. alazhar-international-academy" style={styles.input} />
        </>
      )}

      <Text style={styles.label}>{identifierLabel}</Text>
      <TextInput
        value={identifier}
        onChangeText={setIdentifier}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={role === "school_admin" || role === "parent" || role === "super_admin" ? "email-address" : "default"}
        placeholder={role === "student" ? "Enter admission number" : role === "teacher" ? "Enter employee ID" : "name@example.com"}
        style={styles.input}
      />

      <Text style={styles.label}>Password</Text>
      <TextInput value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" placeholder="Enter password" style={styles.input} />

      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

      <Pressable disabled={submitting} onPress={handleSignIn} style={[styles.submit, submitting && styles.disabled]}>
        {submitting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Sign in</Text>}
      </Pressable>
      <Text style={styles.footnote}>Your school access is verified securely by EduTrack.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: "center", padding: 24, backgroundColor: "#F5F8FC" },
  header: { marginBottom: 28 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "800", letterSpacing: 1 },
  heading: { color: "#0F172A", fontSize: 30, fontWeight: "800", marginTop: 14 },
  subheading: { color: "#64748B", fontSize: 15, marginTop: 6 },
  label: { color: "#334155", fontSize: 13, fontWeight: "700", marginBottom: 8, marginTop: 16 },
  roles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  role: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#FFFFFF" },
  roleSelected: { borderColor: "#0B6E99", backgroundColor: "#E6F4FA" },
  roleText: { color: "#475569", fontSize: 12, fontWeight: "600" },
  roleTextSelected: { color: "#075985" },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14, fontSize: 15, color: "#0F172A" },
  error: { color: "#B91C1C", marginTop: 14, lineHeight: 20 },
  submit: { marginTop: 24, backgroundColor: "#0B6E99", borderRadius: 12, paddingVertical: 16, alignItems: "center" },
  disabled: { opacity: 0.65 },
  submitText: { color: "#FFFFFF", fontWeight: "800", fontSize: 16 },
  footnote: { color: "#94A3B8", textAlign: "center", fontSize: 12, marginTop: 18 },
});
