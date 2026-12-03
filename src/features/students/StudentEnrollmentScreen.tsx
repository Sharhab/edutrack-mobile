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

type SchoolClass = { _id: string; name: string; level?: string };
type ParentItem = { _id: string; userId?: { firstName?: string; lastName?: string; email?: string } };
type CreatedStudent = {
  firstName?: string;
  lastName?: string;
  admissionNumber?: string;
  loginAccount?: { enabled?: boolean; created?: boolean };
  loginCredentials?: { admissionNumber?: string; temporaryPassword?: string } | null;
};

export function StudentEnrollmentScreen() {
  const { user } = useAuth();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [parents, setParents] = useState<ParentItem[]>([]);
  const [selectedParents, setSelectedParents] = useState<string[]>([]);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [admissionNumber, setAdmissionNumber] = useState("");
  const [gender, setGender] = useState<"male" | "female">("male");
  const [classId, setClassId] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<CreatedStudent | null>(null);

  const loadClasses = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [rows, parentRows] = await Promise.all([
        apiRequest<SchoolClass[]>("/classes", { token }),
        apiRequest<ParentItem[]>("/parents", { token }),
      ]);
      setClasses(rows);
      setParents(parentRows);
      if (!classId && rows.length) setClassId(rows[0]._id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load classes.");
    } finally {
      setLoading(false);
    }
  }, [user?.id, classId]);

  useEffect(() => { void loadClasses(); }, [loadClasses]);

  function toggleParent(id: string) {
    setSelectedParents((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  }

  async function submit() {
    setError("");
    setCreated(null);
    if (firstName.trim().length < 2 || lastName.trim().length < 2 || admissionNumber.trim().length < 2 || !classId) {
      setError("Enter the student's first name, last name, admission number and class.");
      return;
    }
    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<CreatedStudent>("/students", {
        method: "POST",
        token,
        body: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          admissionNumber: admissionNumber.trim(),
          gender,
          classId,
          parentIds: selectedParents,
          phone: phone.trim(),
          email: email.trim(),
          status: "active",
          entryType: "new",
        },
      });
      setCreated(result);
      setFirstName("");
      setLastName("");
      setAdmissionNumber("");
      setPhone("");
      setEmail("");
      setSelectedParents([]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to enroll student.");
    } finally {
      setSaving(false);
    }
  }


  async function shareWhatsApp() {
    if (!created?.loginCredentials?.temporaryPassword) return;
    const text = [
      "EduTrack Student Login",
      `Student: ${created.firstName ?? ""} ${created.lastName ?? ""}`,
      `Admission number: ${created.loginCredentials.admissionNumber || created.admissionNumber || ""}`,
      `Temporary password: ${created.loginCredentials.temporaryPassword}`,
      "Keep these credentials private. Change the password after the first sign-in.",
    ].join("\n");
    try { await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`); }
    catch { setError("Unable to open WhatsApp sharing."); }
  }

  async function sharePdf() {
    if (!created?.loginCredentials?.temporaryPassword) return;
    const safe = (value: string) => value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial;padding:25px;color:#172b3a}.slip{border:1px solid #cbd5e1;border-radius:12px;padding:25px}.brand{color:#0b6e99;font-weight:bold}.line{display:flex;justify-content:space-between;border-bottom:1px solid #e2e8f0;padding:13px 0}.label{color:#64748b}.value{font-weight:bold}.note{color:#9a3412;font-size:11px;margin-top:20px}</style></head><body><main class="slip"><div class="brand">EduTrack</div><h2>Student Login Slip</h2><p>${safe(`${created.firstName ?? ""} ${created.lastName ?? ""}`)}</p><div class="line"><span class="label">Admission number</span><strong class="value">${safe(created.loginCredentials.admissionNumber || created.admissionNumber || "")}</strong></div><div class="line"><span class="label">Temporary password</span><strong class="value">${safe(created.loginCredentials.temporaryPassword)}</strong></div><p class="note">Keep this slip private. Change your password after your first sign-in.</p></main></body></html>`;
    try {
      const file = await Print.printToFileAsync({ html });
      if (!await Sharing.isAvailableAsync()) throw new Error("Sharing is not available on this device.");
      await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: "Print or share student login slip", UTI: "com.adobe.pdf" });
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to create student login slip."); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Enroll student</Text>
      <Text style={styles.subtitle}>Create a student record and automatically provision a student login when enabled by the school.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {created && (
        <View style={styles.successCard}>
          <Text style={styles.successTitle}>Student enrolled successfully</Text>
          <Text style={styles.successText}>{created.firstName} {created.lastName} · {created.admissionNumber}</Text>
          {created.loginCredentials?.temporaryPassword ? (
            <>
              <Text style={styles.credentialLabel}>Student login credentials — show once</Text>
              <Text style={styles.credential}>Admission number: {created.loginCredentials.admissionNumber || created.admissionNumber}</Text>
              <Text style={styles.credential}>Temporary password: {created.loginCredentials.temporaryPassword}</Text>
              <Text style={styles.successText}>Deliver these credentials securely to the student or parent. They are not stored in this screen after you leave.</Text>
              <View style={styles.credentialActions}>
                <Pressable onPress={() => void shareWhatsApp()} style={styles.credentialButton}><Text style={styles.credentialButtonText}>Share via WhatsApp</Text></Pressable>
                <Pressable onPress={() => void sharePdf()} style={styles.credentialButton}><Text style={styles.credentialButtonText}>Print / share PDF</Text></Pressable>
              </View>
            </>
          ) : (
            <Text style={styles.successText}>Student login account was not created or is already managed by the school.</Text>
          )}
        </View>
      )}

      <Text style={styles.label}>First name *</Text>
      <TextInput value={firstName} onChangeText={setFirstName} style={styles.input} placeholder="First name" />
      <Text style={styles.label}>Last name *</Text>
      <TextInput value={lastName} onChangeText={setLastName} style={styles.input} placeholder="Last name" />
      <Text style={styles.label}>Admission number *</Text>
      <TextInput value={admissionNumber} onChangeText={setAdmissionNumber} style={styles.input} autoCapitalize="characters" placeholder="Admission number" />
      <Text style={styles.label}>Gender</Text>
      <View style={styles.choices}>
        <Pressable onPress={() => setGender("male")}><Text style={[styles.choice, gender === "male" && styles.choiceActive]}>Male</Text></Pressable>
        <Pressable onPress={() => setGender("female")}><Text style={[styles.choice, gender === "female" && styles.choiceActive]}>Female</Text></Pressable>
      </View>
      <Text style={styles.label}>Class *</Text>
      {loading ? <ActivityIndicator color="#0B6E99" /> : (
        <View style={styles.classList}>
          {classes.map((item) => (
            <Pressable key={item._id} onPress={() => setClassId(item._id)}>
              <Text style={[styles.choice, classId === item._id && styles.choiceActive]}>{item.name}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <Text style={styles.label}>Link parent or guardian (optional)</Text>
      <View style={styles.classList}>
        {parents.map((parent) => {
          const label = [parent.userId?.firstName, parent.userId?.lastName].filter(Boolean).join(" ") || parent.userId?.email || "Parent";
          return (
            <Pressable key={parent._id} onPress={() => toggleParent(parent._id)}>
              <Text style={[styles.choice, selectedParents.includes(parent._id) && styles.choiceActive]}>{label}</Text>
            </Pressable>
          );
        })}
        {!parents.length && <Text style={styles.helper}>No parent accounts are registered yet.</Text>}
      </View>
      <Text style={styles.label}>Phone (optional)</Text>
      <TextInput value={phone} onChangeText={setPhone} style={styles.input} keyboardType="phone-pad" placeholder="Parent or student phone" />
      <Text style={styles.label}>Email (optional)</Text>
      <TextInput value={email} onChangeText={setEmail} style={styles.input} keyboardType="email-address" autoCapitalize="none" placeholder="Email address" />
      <Pressable disabled={saving || loading} onPress={() => void submit()} style={[styles.submit, (saving || loading) && styles.disabled]}>
        {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Enroll student</Text>}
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
  choices: { flexDirection: "row", gap: 8 },
  classList: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  helper: { color: "#94A3B8", fontSize: 11 },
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
