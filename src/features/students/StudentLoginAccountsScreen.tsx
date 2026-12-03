import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type GeneratedCredential = {
  studentId: string;
  student: string;
  admissionNumber: string;
  accountCreated: boolean;
  credentials?: { admissionNumber: string; temporaryPassword: string };
  message?: string;
};

type GenerationResult = {
  processed: number;
  created: number;
  failed: number;
  hasMore: boolean;
  remaining: number;
  results: GeneratedCredential[];
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}

export function StudentLoginAccountsScreen() {
  const [result, setResult] = useState<GenerationResult | null>(null);
  const [history, setHistory] = useState<GeneratedCredential[]>([]);
  const [loading, setLoading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const generateBatch = useCallback(async () => {
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const next = await apiRequest<GenerationResult>("/students/login-accounts/generate", {
        method: "POST",
        token,
      });
      setResult(next);
      setHistory((current) => [...current, ...next.results]);
      setMessage(
        next.created
          ? `Created ${next.created} student login account(s). Credentials are displayed only in this session.`
          : "No new student login accounts were created in this batch."
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to generate student login accounts.");
    } finally {
      setLoading(false);
    }
  }, []);

  async function printSlips() {
    const valid = history.filter((row) => row.credentials?.temporaryPassword);
    if (!valid.length) {
      setError("There are no newly generated credentials to print.");
      return;
    }
    setSharing(true);
    setError("");
    try {
      const cards = valid.map((row) => `
        <section class="slip">
          <div class="brand">EduTrack</div>
          <h2>Student Login Slip</h2>
          <p class="student">${escapeHtml(row.student)}</p>
          <div class="line"><span>Admission number</span><strong>${escapeHtml(row.credentials!.admissionNumber)}</strong></div>
          <div class="line"><span>Temporary password</span><strong>${escapeHtml(row.credentials!.temporaryPassword)}</strong></div>
          <p class="note">Keep this slip private. Change your password after your first sign-in.</p>
          <p class="url">Sign in through your school's EduTrack portal.</p>
        </section>`).join("");
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>
        body{font-family:Arial,sans-serif;color:#172b3a;margin:20px}
        .slip{border:1px solid #cbd5e1;border-radius:12px;padding:22px;margin:0 0 18px;page-break-inside:avoid}
        .brand{font-weight:800;color:#0b6e99;letter-spacing:1px;font-size:13px}
        h2{font-size:18px;margin:10px 0 18px}.student{font-size:16px;font-weight:bold}
        .line{display:flex;justify-content:space-between;border-top:1px solid #e2e8f0;padding:11px 0;gap:15px}
        .line span{color:#64748b}.line strong{font-size:14px}
        .note{font-size:11px;color:#9a3412;margin-top:14px}.url{font-size:10px;color:#64748b}
        @media print{.slip{break-inside:avoid}}
      </style></head><body>${cards}</body></html>`;
      const file = await Print.printToFileAsync({ html });
      const available = await Sharing.isAvailableAsync();
      if (!available) throw new Error("Sharing is not available on this device.");
      await Sharing.shareAsync(file.uri, {
        mimeType: "application/pdf",
        dialogTitle: "Print or share student login slips",
        UTI: "com.adobe.pdf",
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create login slips.");
    } finally {
      setSharing(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Student login accounts</Text>
      <Text style={styles.subtitle}>Create missing student accounts in batches of up to 200. Temporary passwords are returned once and are never saved in the app's offline database.</Text>
      <View style={styles.warning}>
        <Text style={styles.warningTitle}>Before generating</Text>
        <Text style={styles.warningText}>This action creates accounts only for active students who do not already have a login. It does not reset existing passwords or reactivate disabled accounts.</Text>
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      <Pressable disabled={loading} onPress={() => void generateBatch()} style={[styles.submit, loading && styles.disabled]}>
        {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>{result?.hasMore ? "Generate next batch" : "Generate missing student accounts"}</Text>}
      </Pressable>
      {result && (
        <View style={styles.summary}>
          <Text style={styles.summaryTitle}>Latest batch</Text>
          <Text style={styles.summaryText}>Processed: {result.processed} · Created: {result.created} · Failed: {result.failed}</Text>
          {result.hasMore && <Text style={styles.remaining}>{result.remaining} eligible student(s) remain. Generate the next batch when ready.</Text>}
        </View>
      )}
      {!!history.length && (
        <>
          <View style={styles.listHeader}>
            <Text style={styles.sectionTitle}>Generated credentials ({history.length})</Text>
            <Pressable disabled={sharing} onPress={() => void printSlips()} style={styles.printButton}>
              <Text style={styles.printText}>{sharing ? "Preparing…" : "Print / Share PDF"}</Text>
            </Pressable>
          </View>
          {history.map((row, index) => (
            <View key={`${row.studentId}-${index}`} style={styles.credentialCard}>
              <Text style={styles.studentName}>{row.student}</Text>
              {row.credentials ? (
                <>
                  <Text style={styles.credential}>Admission number: {row.credentials.admissionNumber}</Text>
                  <Text style={styles.credential}>Temporary password: {row.credentials.temporaryPassword}</Text>
                </>
              ) : <Text style={styles.failure}>{row.message || "Account was not created."}</Text>}
            </View>
          ))}
          <Text style={styles.helper}>Use Print / Share PDF to save the slips or share them through a compatible app such as WhatsApp. Once you leave this screen, the generated passwords are not retained by this screen.</Text>
        </>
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
  warning: { backgroundColor: "#FFF7E6", borderColor: "#F4D49A", borderWidth: 1, borderRadius: 12, padding: 14, marginTop: 18 },
  warningTitle: { color: "#854D0E", fontWeight: "900", fontSize: 13 },
  warningText: { color: "#854D0E", fontSize: 11, lineHeight: 17, marginTop: 6 },
  submit: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 20 },
  submitText: { color: "#FFFFFF", fontWeight: "900", fontSize: 13 },
  disabled: { opacity: 0.55 },
  summary: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 18 },
  summaryTitle: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  summaryText: { color: "#475569", fontSize: 12, marginTop: 6 },
  remaining: { color: "#0B6E99", fontSize: 11, marginTop: 7 },
  listHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 24, marginBottom: 10, gap: 8 },
  sectionTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900", flex: 1 },
  printButton: { backgroundColor: "#DFF2FA", borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9 },
  printText: { color: "#075985", fontSize: 10, fontWeight: "900" },
  credentialCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 11, padding: 13, marginTop: 8 },
  studentName: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  credential: { color: "#334155", fontSize: 12, marginTop: 7, fontWeight: "700" },
  failure: { color: "#B91C1C", fontSize: 11, marginTop: 6 },
  helper: { color: "#829AB1", fontSize: 11, lineHeight: 17, marginTop: 12 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
