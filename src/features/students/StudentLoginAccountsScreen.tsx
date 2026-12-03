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
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";
import {
  buildStudentCredentialMessage,
  shareStudentCredentialSlips,
  type StudentCredential,
} from "@/services/studentCredentials";

type Student = { _id: string; firstName: string; lastName: string; admissionNumber: string; classId?: { name?: string } | string };
type GenerationResult = {
  processed: number;
  created: number;
  failed: number;
  hasMore: boolean;
  remaining: number;
  results: Array<{
    studentId: string;
    student: string;
    admissionNumber: string;
    accountCreated: boolean;
    credentials?: { admissionNumber: string; temporaryPassword: string };
    message?: string;
  }>;
};

export function StudentLoginAccountsScreen() {
  const { user } = useAuth();
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [credentials, setCredentials] = useState<StudentCredential[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [exporting, setExporting] = useState(false);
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

  async function generateMissing() {
    setGenerating(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<GenerationResult>("/students/login-accounts/generate", {
        method: "POST",
        token,
      });
      const issued = result.results.filter((item) => item.accountCreated && item.credentials).map((item) => ({
        studentId: item.studentId,
        student: item.student,
        admissionNumber: item.admissionNumber,
        credentials: item.credentials!,
      }));
      setCredentials((current) => [...current, ...issued]);
      setHasMore(result.hasMore);
      setRemaining(result.remaining);
      setMessage(`Processed ${result.processed}. Created ${result.created} accounts. Failed: ${result.failed}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to generate student accounts.");
    } finally {
      setGenerating(false);
    }
  }

  async function resetPassword() {
    setError("");
    setMessage("");
    if (!selectedStudentId) {
      setError("Select a student.");
      return;
    }
    if (temporaryPassword.length < 12) {
      setError("Temporary password must be at least 12 characters.");
      return;
    }
    setResetting(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<{
        studentId: string;
        admissionNumber: string;
        student?: string;
      }>(`/students/${encodeURIComponent(selectedStudentId)}/reset-password`, {
        method: "POST",
        token,
        body: { temporaryPassword },
      });
      const student = students.find((item) => item._id === selectedStudentId);
      const issued: StudentCredential = {
        studentId: result.studentId,
        student: result.student || [student?.firstName, student?.lastName].filter(Boolean).join(" "),
        admissionNumber: result.admissionNumber,
        credentials: { admissionNumber: result.admissionNumber, temporaryPassword },
      };
      setCredentials((current) => [...current, issued]);
      setTemporaryPassword("");
      setMessage("Student password reset. The new credential is shown once below.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to reset student password.");
    } finally {
      setResetting(false);
    }
  }

  async function shareAll() {
    setExporting(true);
    setError("");
    try {
      await shareStudentCredentialSlips(credentials);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to export credential slips.");
    } finally {
      setExporting(false);
    }
  }

  async function shareWhatsApp(item: StudentCredential) {
    const url = `https://wa.me/?text=${encodeURIComponent(buildStudentCredentialMessage(item))}`;
    try {
      await Linking.openURL(url);
    } catch {
      setError("Unable to open WhatsApp sharing. You can use the PDF slips instead.");
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Student login accounts</Text>
      <Text style={styles.subtitle}>Generate missing accounts, reset passwords and share one-time login slips securely.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Generate missing student accounts</Text>
        <Text style={styles.helper}>The server processes up to 200 students per request and returns temporary credentials once only.</Text>
        <Pressable disabled={generating} onPress={() => void generateMissing()} style={[styles.primaryButton, generating && styles.disabled]}>
          {generating ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>{hasMore ? "Generate next batch" : "Generate missing accounts"}</Text>}
        </Pressable>
        {hasMore && <Text style={styles.helper}>{remaining} students still need accounts.</Text>}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Reset an existing student&apos;s password</Text>
        {loading ? <ActivityIndicator color="#0B6E99" /> : (
          <View style={styles.studentChoices}>
            {students.map((student) => (
              <Pressable key={student._id} onPress={() => setSelectedStudentId(student._id)}>
                <Text style={[styles.choice, selectedStudentId === student._id && styles.choiceActive]}>
                  {student.firstName} {student.lastName} · {student.admissionNumber}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
        <Text style={styles.label}>New temporary password (minimum 12 characters)</Text>
        <TextInput value={temporaryPassword} onChangeText={setTemporaryPassword} secureTextEntry autoCapitalize="none" style={styles.input} placeholder="Enter strong temporary password" />
        <Pressable disabled={resetting} onPress={() => void resetPassword()} style={[styles.secondaryButton, resetting && styles.disabled]}>
          <Text style={styles.secondaryText}>{resetting ? "Resetting…" : "Reset password"}</Text>
        </Pressable>
      </View>

      {credentials.length > 0 && (
        <View style={styles.section}>
          <View style={styles.credentialsHeader}>
            <Text style={styles.sectionTitle}>New credentials ({credentials.length})</Text>
            <Pressable disabled={exporting} onPress={() => void shareAll()}><Text style={styles.export}>{exporting ? "Preparing…" : "Export PDF slips"}</Text></Pressable>
          </View>
          <Text style={styles.helper}>These passwords are displayed only in this screen session. Export or share them securely before leaving.</Text>
          {credentials.map((item) => (
            <View key={item.studentId} style={styles.credentialCard}>
              <Text style={styles.studentName}>{item.student}</Text>
              <Text style={styles.credentialLine}>Admission number: {item.credentials.admissionNumber || item.admissionNumber}</Text>
              <Text style={styles.credentialLine}>Temporary password: {item.credentials.temporaryPassword}</Text>
              <Pressable onPress={() => void shareWhatsApp(item)} style={styles.whatsappButton}>
                <Text style={styles.whatsappText}>Share with WhatsApp</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 15, marginTop: 17 },
  section: { marginTop: 22 },
  sectionTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900" },
  helper: { color: "#64748B", fontSize: 11, lineHeight: 17, marginTop: 7 },
  primaryButton: { backgroundColor: "#0B6E99", borderRadius: 9, padding: 13, alignItems: "center", marginTop: 14 },
  primaryText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  studentChoices: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 10, maxHeight: 220 },
  choice: { color: "#475569", backgroundColor: "#F1F5F9", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7, fontSize: 10, fontWeight: "700" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA" },
  label: { color: "#475569", fontSize: 11, fontWeight: "800", marginTop: 13, marginBottom: 7 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 12 },
  secondaryButton: { borderWidth: 1, borderColor: "#0B6E99", borderRadius: 9, padding: 12, alignItems: "center", marginTop: 13 },
  secondaryText: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  credentialsHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  export: { color: "#0B6E99", fontSize: 10, fontWeight: "900" },
  credentialCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 9 },
  studentName: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  credentialLine: { color: "#14532D", fontSize: 11, fontWeight: "800", marginTop: 7 },
  whatsappButton: { alignSelf: "flex-start", backgroundColor: "#DCFCE7", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, marginTop: 12 },
  whatsappText: { color: "#166534", fontSize: 10, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
