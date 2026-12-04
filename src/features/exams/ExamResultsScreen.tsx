import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type ExamResults = {
  exam: { _id: string; title: string; classId?: { name?: string }; subjectId?: { name?: string } };
  summary: { totalAttempts: number; submitted: number; inProgress: number; averageScore?: number; averagePercentage?: number };
  results: Array<{
    attemptId: string;
    studentId: string;
    studentName: string;
    admissionNumber: string;
    status: string;
    score: number | null;
    totalMarks: number;
    percentage: number | null;
    isManuallyAdjusted?: boolean;
    startedAt?: string;
    submittedAt?: string;
  }>;
};

export function ExamResultsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [data, setData] = useState<ExamResults | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    if (!user?.id || !id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      setData(await apiRequest<ExamResults>(`/cbt/exams/${encodeURIComponent(id)}/results`, { token }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load exam results.");
    } finally {
      setLoading(false);
    }
  }, [user?.id, id]);

  useEffect(() => { void load(); }, [load]);


  async function syncResults() {
    setSyncing(true); setError(""); setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<Record<string, unknown>>(`/cbt/exams/${encodeURIComponent(id)}/sync-results`, {
        method: "POST", token,
      });
      setMessage(String(result.message ?? "Exam results synchronized to the academic result records."));
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to synchronize CBT results.");
    } finally {
      setSyncing(false);
    }
  }



  if (loading) return <View style={styles.center}><ActivityIndicator color="#0B6E99" size="large" /></View>;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Exam results</Text>
      <Text style={styles.subtitle}>{data?.exam.title || "Examination"}</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {data && <Pressable disabled={syncing} onPress={() => void syncResults()} style={styles.syncButton}><Text style={styles.syncText}>{syncing ? "Synchronizing…" : "Synchronize scores to student results"}</Text></Pressable>}
      {data && (
        <>
          <View style={styles.summary}>
            <Metric label="Attempts" value={String(data.summary.totalAttempts)} />
            <Metric label="Submitted" value={String(data.summary.submitted)} />
            <Metric label="In progress" value={String(data.summary.inProgress)} />
          </View>
          <Text style={styles.sectionTitle}>Student attempts</Text>
          {data.results.map((item) => (
            <View key={item.attemptId} style={styles.card}>
              <Text style={styles.student}>{item.studentName}</Text>
              <Text style={styles.meta}>{item.admissionNumber} · {item.status.replace("_", " ")}</Text>
              <Text style={styles.score}>{item.score === null ? "—" : item.score} / {item.totalMarks} {item.percentage !== null ? `· ${item.percentage}%` : ""}</Text>
              {item.isManuallyAdjusted && <Text style={styles.adjusted}>Manually adjusted</Text>}
              {!!item.submittedAt && <Text style={styles.meta}>Submitted {new Date(item.submittedAt).toLocaleString()}</Text>}
              {item.status === "submitted" && (
                <Pressable onPress={() => router.push(`/(admin)/exams/${id}/attempts/${item.attemptId}` as never)} style={styles.reviewButton}>
                  <Text style={styles.reviewText}>Review answers</Text>
                </Pressable>
              )}
            </View>
          ))}
          {!data.results.length && <Text style={styles.empty}>No attempts have been recorded yet.</Text>}
        </>
      )}
    </ScrollView>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB" },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, marginTop: 6 },
  summary: { flexDirection: "row", gap: 8, marginTop: 20 },
  metric: { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 10, padding: 11, borderWidth: 1, borderColor: "#E2EAF0" },
  metricValue: { color: "#0B6E99", fontSize: 19, fontWeight: "900" },
  metricLabel: { color: "#64748B", fontSize: 9, marginTop: 4 },
  sectionTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900", marginTop: 24 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 10 },
  student: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  meta: { color: "#94A3B8", fontSize: 10, marginTop: 5 },
  adjusted: { color: "#166534", fontSize: 9, fontWeight: "900", marginTop: 4 },
  score: { color: "#0B6E99", fontSize: 15, fontWeight: "900", marginTop: 9 },
  reviewButton: { alignSelf: "flex-start", backgroundColor: "#E4F4FA", borderRadius: 8, paddingHorizontal: 11, paddingVertical: 8, marginTop: 12 },
  reviewText: { color: "#075985", fontSize: 10, fontWeight: "900" },
  empty: { color: "#64748B", fontSize: 12, marginTop: 20 },
  syncButton: { backgroundColor: "#0B6E99", borderRadius: 9, padding: 12, alignItems: "center", marginTop: 15 },
  syncText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
