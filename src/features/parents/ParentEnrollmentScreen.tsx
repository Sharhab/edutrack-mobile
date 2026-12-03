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

type Student = { _id: string; firstName: string; lastName: string; admissionNumber: string };
type IssuedParent = { firstName: string; lastName: string; email: string; password: string };

export function ParentEnrollmentScreen() {
  const { user } = useAuth();
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudents, setSelectedStudents] = useState<string[]>([]);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [relationship, setRelationship] = useState("Parent");
  const [occupation, setOccupation] = useState("");
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [issued, setIssued] = useState<IssuedParent | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadStudents = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      setStudents(await apiRequest<Student[]>("/students", { token }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load students.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void loadStudents(); }, [loadStudents]);

  function toggleStudent(id: string) {
    setSelectedStudents((current) => current.includes(id)
      ? current.filter((item) => item !== id)
      : [...current, id]);
  }

  async function submit() {
    setError("");
    setMessage("");
    setIssued(null);
    if (firstName.trim().length < 2 || lastName.trim().length < 2 || !email.includes("@") || password.length < 12) {
      setError("Enter valid names, email and a password of at least 12 characters.");
      return;
    }
    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest("/parents", {
        method: "POST",
        token,
        body: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          password,
          occupation: occupation.trim(),
          address: address.trim(),
          relationshipToStudent: relationship.trim(),
          studentIds: selectedStudents,
        },
      });
      setIssued({ firstName, lastName, email: email.trim().toLowerCase(), password });
      setFirstName("");
      setLastName("");
      setEmail("");
      setPhone("");
      setPassword("");
      setOccupation("");
      setAddress("");
      setSelectedStudents([]);
      setMessage("Parent account created. Share the credentials securely.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to create parent account.");
    } finally {
      setSaving(false);
    }
  }

  async function shareWhatsApp() {
    if (!issued) return;
    const text = [
      "EduTrack Parent Login",
      `Name: ${issued.firstName} ${issued.lastName}`,
      `Email: ${issued.email}`,
      `Temporary password: ${issued.password}`,
      "Keep your login details private.",
    ].join("\n");
    try {
      await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`);
    } catch {
      setError("Unable to open WhatsApp sharing.");
    }
  }


  async function sharePdf() {
    if (!issued) return;
    try {
      const safe = (value: string) => value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial;padding:25px;color:#172b3a}.slip{border:1px solid #cbd5e1;border-radius:12px;padding:25px}.brand{color:#0b6e99;font-weight:bold}.line{display:flex;justify-content:space-between;border-bottom:1px solid #e2e8f0;padding:13px 0}.label{color:#64748b}.value{font-weight:bold}.note{color:#9a3412;font-size:11px;margin-top:20px}</style></head><body><main class="slip"><div class="brand">EduTrack</div><h2>Parent Login Slip</h2><p>${safe(issued.firstName)} ${safe(issued.lastName)}</p><div class="line"><span class="label">Email</span><strong class="value">${safe(issued.email)}</strong></div><div class="line"><span class="label">Temporary password</span><strong class="value">${safe(issued.password)}</strong></div><p class="note">Keep this slip private. Change your password after your first sign-in.</p></main></body></html>`;
      const file = await Print.printToFileAsync({ html });
      if (!await Sharing.isAvailableAsync()) throw new Error("Sharing is not available on this device.");
      await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: "Print or share parent login slip", UTI: "com.adobe.pdf" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to create parent login slip.");
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Add parent or guardian</Text>
      <Text style={styles.subtitle}>Create a parent login and optionally link the parent to existing students.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {issued && (
        <View style={styles.credentialCard}>
          <Text style={styles.credentialTitle}>Parent login created</Text>
          <Text style={styles.credential}>Email: {issued.email}</Text>
          <Text style={styles.credential}>Temporary password: {issued.password}</Text>
          <Pressable onPress={() => void shareWhatsApp()} style={styles.whatsapp}><Text style={styles.whatsappText}>Share with WhatsApp</Text></Pressable>
          <Pressable onPress={() => void sharePdf()} style={styles.whatsapp}><Text style={styles.whatsappText}>Print / share PDF login slip</Text></Pressable>
        </View>
      )}
      <Text style={styles.label}>First name *</Text>
      <TextInput value={firstName} onChangeText={setFirstName} style={styles.input} placeholder="First name" />
      <Text style={styles.label}>Last name *</Text>
      <TextInput value={lastName} onChangeText={setLastName} style={styles.input} placeholder="Last name" />
      <Text style={styles.label}>Email *</Text>
      <TextInput value={email} onChangeText={setEmail} style={styles.input} autoCapitalize="none" keyboardType="email-address" placeholder="Email address" />
      <Text style={styles.label}>Phone</Text>
      <TextInput value={phone} onChangeText={setPhone} style={styles.input} keyboardType="phone-pad" placeholder="Phone number" />
      <Text style={styles.label}>Temporary password * (minimum 12 characters)</Text>
      <TextInput value={password} onChangeText={setPassword} style={styles.input} secureTextEntry autoCapitalize="none" placeholder="Strong temporary password" />
      <Text style={styles.label}>Relationship to student</Text>
      <TextInput value={relationship} onChangeText={setRelationship} style={styles.input} placeholder="Parent / Guardian" />
      <Text style={styles.label}>Occupation</Text>
      <TextInput value={occupation} onChangeText={setOccupation} style={styles.input} placeholder="Occupation" />
      <Text style={styles.label}>Address</Text>
      <TextInput value={address} onChangeText={setAddress} style={styles.input} placeholder="Home address" />
      <Text style={styles.label}>Link students (optional)</Text>
      {loading ? <ActivityIndicator color="#0B6E99" /> : (
        <View style={styles.students}>
          {students.map((student) => (
            <Pressable key={student._id} onPress={() => toggleStudent(student._id)}>
              <Text style={[styles.choice, selectedStudents.includes(student._id) && styles.choiceActive]}>
                {student.firstName} {student.lastName} · {student.admissionNumber}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      <Pressable disabled={saving || loading} onPress={() => void submit()} style={[styles.submit, (saving || loading) && styles.disabled]}>
        {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Create parent account</Text>}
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
  label: { color: "#334155", fontSize: 11, fontWeight: "800", marginTop: 15, marginBottom: 6 },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 12, color: "#1E293B", fontSize: 12 },
  students: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 8, fontSize: 10, fontWeight: "700" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  submit: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 15, alignItems: "center", marginTop: 22 },
  submitText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  credentialCard: { backgroundColor: "#DCFCE7", borderRadius: 12, padding: 14, marginTop: 16 },
  credentialTitle: { color: "#166534", fontSize: 14, fontWeight: "900" },
  credential: { color: "#14532D", fontSize: 12, fontWeight: "800", marginTop: 7 },
  whatsapp: { alignSelf: "flex-start", backgroundColor: "#166534", borderRadius: 8, paddingHorizontal: 11, paddingVertical: 8, marginTop: 12 },
  whatsappText: { color: "#FFFFFF", fontSize: 10, fontWeight: "900" },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
