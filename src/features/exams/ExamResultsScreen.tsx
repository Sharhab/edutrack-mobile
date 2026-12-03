import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type ResultRow = { attemptId: string; studentName: string; admissionNumber: string; status: string; score: number | null; totalMarks: number; percentage: number | null };
type ResultsData = { exam: { title: string }; summary: { totalAttempts: number; submitted: number; inProgress: number }; results: ResultRow[] };

export function ExamResultsScreen() {
  const params = useLocalSearchParams<{ examId?: string }>();
  const router = useRouter();
  const examId = String(params.examId ?? "");
  const [data, setData] = useState<ResultsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const token = await sessionStorage.getToken();
        if (!token) throw new Error("Please sign in again.");
        const result = await apiRequest<ResultsData>(`/cbt/exams/${encodeURIComponent(examId)}/results`, { token });
        setData(result);
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load exam results."); }
      finally { setLoading(false); }
    })();
  }, [examId]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack CBT</Text>
      <Text style={styles.title}>Exam results</Text>
      <Text style={styles.subtitle}>{data?.exam?.title ?? "Student attempts and submitted scores"}</Text>
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : error ? <Text style={styles.error}>{error}</Text> : (
        <>
          <View style={styles.summary}>
            <View style={styles.metric}><Text style={styles.value}>{data?.summary.totalAttempts ?? 0}</Text><Text style={styles.label}>Attempts</Text></View>
            <View style={styles.metric}><Text style={styles.value}>{data?.summary.submitted ?? 0}</Text><Text style={styles.label}>Submitted</Text></View>
            <View style={styles.metric}><Text style={styles.value}>{data?.summary.inProgress ?? 0}</Text><Text style={styles.label}>In progress</Text></View>
          </View>
          {data?.results.map((row) => (
            <View key={row.attemptId} style={styles.card}>
              <Text style={styles.student}>{row.studentName}</Text>
              <Text style={styles.meta}>{row.admissionNumber} · {row.status.replace("_", " ")}</Text>
              <Text style={styles.score}>{row.score === null ? "Not submitted" : `${row.score} / ${row.totalMarks} · ${row.percentage ?? 0}%`}</Text>
              {row.status === "submitted" && <Pressable onPress={() => router.push({ pathname: "/(admin)/exam-review", params: { examId, attemptId: row.attemptId } })} style={styles.review}><Text style={styles.reviewText}>Review answers</Text></Pressable>}
            </View>
          ))}
          {!data?.results.length && <View style={styles.card}><Text style={styles.student}>No student attempts yet.</Text></View>}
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
  summary: { flexDirection: "row", gap: 8, marginTop: 20 },
  metric: { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 11, padding: 12, borderWidth: 1, borderColor: "#E2EAF0" },
  value: { color: "#0B6E99", fontSize: 20, fontWeight: "900" },
  label: { color: "#64748B", fontSize: 10, marginTop: 5 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 13, borderWidth: 1, borderColor: "#E2EAF0", padding: 15, marginTop: 11 },
  student: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  meta: { color: "#64748B", fontSize: 11, marginTop: 5, textTransform: "capitalize" },
  score: { color: "#0B6E99", fontSize: 13, fontWeight: "900", marginTop: 9 },
  review: { alignSelf: "flex-start", backgroundColor: "#DFF2FA", borderRadius: 9, paddingHorizontal: 13, paddingVertical: 9, marginTop: 12 },
  reviewText: { color: "#075985", fontSize: 11, fontWeight: "900" },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", padding: 10, borderRadius: 9, marginTop: 14 },
});
