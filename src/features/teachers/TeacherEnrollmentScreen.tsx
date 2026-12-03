import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type SchoolClass = { _id: string; name: string };
type CreatedTeacher = {
  firstName?: string;
  lastName?: string;
  employeeId?: string;
  userId?: { firstName?: string; lastName?: string };
  loginCredentials?: { employeeId?: string; email?: string; temporaryPassword?: string };
};

export function TeacherEnrollmentScreen() {
  const { user } = useAuth();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<CreatedTeacher | null>(null);

  const loadClasses = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      setClasses(await apiRequest<SchoolClass[]>("/classes", { token }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load classes.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void loadClasses(); }, [loadClasses]);

  function toggleClass(id: string) {
    setSelectedClasses((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  }

  async function submit() {
    setError("");
    setCreated(null);
    if (firstName.trim().length < 2 || lastName.trim().length < 2 || !selectedClasses.length) {
      setError("Enter the teacher's first and last name and assign at least one class.");
      return;
    }
    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<CreatedTeacher>("/teachers", {
        method: "POST",
        token,
        body: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          employeeId: employeeId.trim(),
          email: email.trim(),
          phone: phone.trim(),
          classIds: selectedClasses,
          gender: "male",
          status: "active",
        },
      });
      setCreated(result);
      setFirstName("");
      setLastName("");
      setEmployeeId("");
      setEmail("");
      setPhone("");
      setSelectedClasses([]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to create teacher account.");
    } finally {
      setSaving(false);
    }
  }


  async function shareWhatsApp() {
    if (!created?.loginCredentials) return;
    const credentials = created.loginCredentials;
    const text = [
      "EduTrack Teacher Login",
      `Name: ${created.firstName || created.userId?.firstName || ""} ${created.lastName || created.userId?.lastName || ""}`,
      `Employee ID: ${credentials.employeeId || created.employeeId || ""}`,
      `Email: ${credentials.email || ""}`,
      `Temporary password: ${credentials.temporaryPassword || ""}`,
      "Keep these credentials private and change the password after first sign-in.",
    ].join("\n");
    try { await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`); }
    catch { setError("Unable to open WhatsApp sharing."); }
  }

  async function sharePdf() {
    if (!created?.loginCredentials) return;
    const credentials = created.loginCredentials;
    const safe = (value: string) => value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial;padding:25px;color:#172b3a}.slip{border:1px solid #cbd5e1;border-radius:12px;padding:25px}.brand{color:#0b6e99;font-weight:bold}.line{display:flex;justify-content:space-between;border-bottom:1px solid #e2e8f0;padding:13px 0}.label{color:#64748b}.value{font-weight:bold}.note{color:#9a3412;font-size:11px;margin-top:20px}</style></head><body><main class="slip"><div class="brand">EduTrack</div><h2>Teacher Login Slip</h2><p>${safe(`${created.firstName || created.userId?.firstName || ""} ${created.lastName || created.userId?.lastName || ""}`)}</p><div class="line"><span class="label">Employee ID</span><strong class="value">${safe(credentials.employeeId || created.employeeId || "")}</strong></div><div class="line"><span class="label">Email</span><strong class="value">${safe(credentials.email || "")}</strong></div><div class="line"><span class="label">Temporary password</span><strong class="value">${safe(credentials.temporaryPassword || "")}</strong></div><p class="note">Keep this slip private. Change your password after your first sign-in.</p></main></body></html>`;
    try {
      const file = await Print.printToFileAsync({ html });
      if (!await Sharing.isAvailableAsync()) throw new Error("Sharing is not available on this device.");
      await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: "Print or share teacher login slip", UTI: "com.adobe.pdf" });
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to create teacher login slip."); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Add teacher</Text>
      <Text style={styles.subtitle}>Create a teacher profile, login account and class assignments.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {created && (
        <View style={styles.successCard}>
          <Text style={styles.successTitle}>Teacher created successfully</Text>
          <Text style={styles.successText}>{created.firstName || created.userId?.firstName} {created.lastName || created.userId?.lastName}</Text>
          {created.loginCredentials && (
            <>
              <Text style={styles.credentialLabel}>Login credentials — show once</Text>
              <Text style={styles.credential}>Employee ID: {created.loginCredentials.employeeId || created.employeeId}</Text>
              {!!created.loginCredentials.email && <Text style={styles.credential}>Email: {created.loginCredentials.email}</Text>}
              <Text style={styles.credential}>Temporary password: {created.loginCredentials.temporaryPassword}</Text>
              <Text style={styles.successText}>Deliver the temporary password securely to the teacher.</Text>
              <View style={styles.credentialActions}>
                <Pressable onPress={() => void shareWhatsApp()} style={styles.credentialButton}><Text style={styles.credentialButtonText}>Share via WhatsApp</Text></Pressable>
                <Pressable onPress={() => void sharePdf()} style={styles.credentialButton}><Text style={styles.credentialButtonText}>Print / share PDF</Text></Pressable>
              </View>
            </>
          )}
        </View>
      )}
      <Text style={styles.label}>First name *</Text>
      <TextInput value={firstName} onChangeText={setFirstName} style={styles.input} placeholder="First name" />
      <Text style={styles.label}>Last name *</Text>
      <TextInput value={lastName} onChangeText={setLastName} style={styles.input} placeholder="Last name" />
      <Text style={styles.label}>Employee ID (optional)</Text>
      <TextInput value={employeeId} onChangeText={setEmployeeId} style={styles.input} placeholder="Leave blank to generate automatically" />
      <Text style={styles.label}>Email (optional)</Text>
      <TextInput value={email} onChangeText={setEmail} style={styles.input} autoCapitalize="none" keyboardType="email-address" placeholder="Email address" />
      <Text style={styles.label}>Phone (optional)</Text>
      <TextInput value={phone} onChangeText={setPhone} style={styles.input} keyboardType="phone-pad" placeholder="Phone number" />
      <Text style={styles.label}>Assign classes *</Text>
      {loading ? <ActivityIndicator color="#0B6E99" /> : (
        <View style={styles.classes}>
          {classes.map((item) => (
            <Pressable key={item._id} onPress={() => toggleClass(item._id)}>
              <Text style={[styles.choice, selectedClasses.includes(item._id) && styles.choiceActive]}>{item.name}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <Pressable disabled={saving || loading} onPress={() => void submit()} style={[styles.submit, (saving || loading) && styles.disabled]}>
        {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Create teacher</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 17, marginBottom: 7 },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 13, color: "#1E293B", fontSize: 13 },
  classes: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 13, paddingVertical: 10, fontSize: 12, fontWeight: "700" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  submit: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 24 },
  submitText: { color: "#FFFFFF", fontWeight: "900", fontSize: 14 },
  disabled: { opacity: 0.55 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  successCard: { backgroundColor: "#DCFCE7", borderRadius: 12, padding: 15, marginTop: 16 },
  successTitle: { color: "#166534", fontWeight: "900", fontSize: 15 },
  successText: { color: "#166534", fontSize: 12, lineHeight: 18, marginTop: 8 },
  credentialLabel: { color: "#14532D", fontSize: 11, fontWeight: "900", marginTop: 13 },
  credentialActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  credentialButton: { backgroundColor: "#166534", borderRadius: 8, paddingHorizontal: 11, paddingVertical: 8 },
  credentialButtonText: { color: "#FFFFFF", fontSize: 10, fontWeight: "900" },
  credential: { color: "#14532D", fontSize: 13, fontWeight: "900", marginTop: 6 },
});
