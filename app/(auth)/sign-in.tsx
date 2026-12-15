import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/contexts/AuthContext";
import EduTrackWordmark from "@/components/EduTrackWordmark";
import type { UserRole } from "@/types/roles";

const roles: { value: UserRole; label: string }[] = [
  { value: "school_admin", label: "School Admin" },
  { value: "teacher", label: "Teacher" },
  { value: "student", label: "Student" },
  { value: "parent", label: "Parent" },
];

export default function SignInScreen() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [role, setRole] = useState<UserRole>("school_admin");
  const [showSuperAdminLogin, setShowSuperAdminLogin] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [tenantSlug, setTenantSlug] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSignIn() {
    setError("");
    const loginIdentifier = identifier.trim();
    const schoolSlug = tenantSlug.trim().toLowerCase();

    if (!password.trim() || !loginIdentifier) {
      setError("Enter your login details.");
      return;
    }
    if (role === "teacher" && !loginIdentifier.includes("@") && !schoolSlug) {
      setError("Enter your school's portal slug to sign in with Employee ID.");
      return;
    }
    if ((role === "school_admin" || role === "parent" || role === "super_admin") && !loginIdentifier.includes("@")) {
      setError("Enter the email address linked to your account.");
      return;
    }

    setSubmitting(true);
    try {
      if (role === "student") {
        await signIn({ role, admissionNumber: loginIdentifier, password, ...(schoolSlug ? { tenantSlug: schoolSlug } : {}) });
      } else if (role === "teacher") {
        await signIn({ role, identifier: loginIdentifier, password, ...(schoolSlug ? { tenantSlug: schoolSlug } : {}) });
      } else {
        await signIn({ role, email: loginIdentifier, password });
      }
      router.replace("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to sign in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const student = role === "student";
  const teacher = role === "teacher";
  const identifierLabel = student ? "Admission number" : teacher ? "Email or Employee ID" : "Email address";
  const needsSchoolSlug = student || teacher;

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <Pressable onLongPress={() => setShowSuperAdminLogin(true)} delayLongPress={1800} accessibilityRole="button" accessibilityLabel="EduTrack logo. Press and hold for administrator access." style={styles.logoPressable}><EduTrackWordmark /></Pressable>
        <Text style={styles.heading}>Welcome back</Text>
        <Text style={styles.subheading}>Sign in to your school account</Text>
      </View>
      <Text style={styles.label}>Choose your account type</Text>
      <View style={styles.roles}>
        {roles.map((item) => (
          <Pressable key={item.value} accessibilityRole="button" accessibilityState={{ selected: role === item.value }} onPress={() => { setRole(item.value); setIdentifier(""); setTenantSlug(""); setError(""); }} style={[styles.role, role === item.value && styles.roleSelected]}>
            <Text style={[styles.roleText, role === item.value && styles.roleTextSelected]}>{item.label}</Text>
          </Pressable>
        ))}
        {showSuperAdminLogin && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: role === "super_admin" }}
            onPress={() => { setRole("super_admin"); setIdentifier(""); setTenantSlug(""); setError(""); }}
            style={[styles.role, role === "super_admin" && styles.roleSelected]}
          >
            <Text style={[styles.roleText, role === "super_admin" && styles.roleTextSelected]}>Super Admin</Text>
          </Pressable>
        )}
      </View>
      <Text style={styles.label}>{identifierLabel}</Text>
      <TextInput
        value={identifier}
        onChangeText={setIdentifier}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={student || (teacher && !identifier.includes("@")) ? "default" : "email-address"}
        textContentType={student ? "username" : teacher ? "username" : "emailAddress"}
        placeholder={student ? "Enter admission number" : teacher ? "Enter email or Employee ID" : "name@example.com"}
        placeholderTextColor="#94A3B8"
        style={styles.input}
      />
      {needsSchoolSlug && (
        <>
          <Text style={styles.label}>School portal slug {teacher && !identifier.includes("@") ? "(required)" : "(optional)"}</Text>
          <TextInput
            value={tenantSlug}
            onChangeText={setTenantSlug}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="default"
            textContentType="URL"
            placeholder="e.g. greenfield"
            placeholderTextColor="#94A3B8"
            style={styles.input}
          />
          <Text style={styles.hint}>Use the school name at the start of its EduTrack portal address.</Text>
        </>
      )}
      <Text style={styles.label}>Password</Text>
      <TextInput value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" textContentType="password" placeholder="Enter password" placeholderTextColor="#94A3B8" style={styles.input} />
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Pressable disabled={submitting} onPress={handleSignIn} style={[styles.submit, submitting && styles.disabled]}>
        {submitting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Sign in</Text>}
      </Pressable>
      <Text style={styles.footnote}>Secure access to your school, wherever you are.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 24, paddingVertical: 44, backgroundColor: "#F5F8FC" },
  header: { marginBottom: 28 },
  logoPressable: { width: "100%", maxWidth: 270, height: 76, alignSelf: "center", justifyContent: "center" },
  heading: { color: "#0F172A", fontSize: 34, fontWeight: "800", marginTop: 14, letterSpacing: -0.8 },
  subheading: { color: "#64748B", fontSize: 17, marginTop: 7 },
  label: { color: "#334155", fontSize: 15, fontWeight: "700", marginBottom: 9, marginTop: 19 },
  roles: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  role: { borderWidth: 1, borderColor: "#D5DFEA", borderRadius: 14, paddingHorizontal: 15, paddingVertical: 13, backgroundColor: "#FFFFFF" },
  roleSelected: { borderColor: "#0B78A5", backgroundColor: "#E6F4FA" },
  roleText: { color: "#475569", fontSize: 14, fontWeight: "600" },
  roleTextSelected: { color: "#075985", fontWeight: "700" },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D5DFEA", borderRadius: 15, paddingHorizontal: 17, paddingVertical: 17, fontSize: 17, color: "#0F172A" },
  hint: { color: "#64748B", fontSize: 12, marginTop: 7 },
  error: { color: "#B91C1C", marginTop: 14, lineHeight: 21 },
  submit: { marginTop: 26, backgroundColor: "#0B6E99", borderRadius: 16, paddingVertical: 19, alignItems: "center", shadowColor: "#075985", shadowOpacity: 0.16, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  disabled: { opacity: 0.65 },
  submitText: { color: "#FFFFFF", fontWeight: "800", fontSize: 18 },
  footnote: { color: "#94A3B8", textAlign: "center", fontSize: 13, marginTop: 20 },
});
