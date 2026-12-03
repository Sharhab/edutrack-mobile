import { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type ExamItem = {
  _id: string;
  title: string;
  instructions?: string;
  status: "draft" | "published" | "closed";
  durationMinutes: number;
  startsAt: string;
  endsAt: string;
  classId?: { name?: string };
  subjectId?: { name?: string };
  sessionId?: { name?: string };
  termId?: { name?: string };
};

export function AdminExamsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<ExamItem[]>("/cbt/exams", { token });
      setExams(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load exams.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  async function changeStatus(exam: ExamItem, action: "publish" | "close") {
    setBusyId(exam._id);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(`/cbt/exams/${encodeURIComponent(exam._id)}/${action}`, {
        method: "PATCH",
        token,
      });
      setMessage(action === "publish" ? "Exam published successfully." : "Exam closed successfully.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update exam.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>CBT management</Text>
      <Text style={styles.subtitle}>Create examinations, review submitted answers and control publication status.</Text>
      <Pressable onPress={() => router.push("/(admin)/create-exam")} style={styles.createButton}><Text style={styles.createText}>+ Create examination</Text></Pressable>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 32 }} /> : exams.length ? exams.map((exam) => (
        <View key={exam._id} style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.examTitle}>{exam.title}</Text>
            <Text style={[styles.status, exam.status === "published" ? styles.published : exam.status === "closed" ? styles.closed : styles.draft]}>{exam.status}</Text>
          </View>
          <Text style={styles.meta}>{exam.classId?.name || "Class"} · {exam.subjectId?.name || "Subject"}</Text>
          <Text style={styles.meta}>{exam.sessionId?.name || "Session"} · {exam.termId?.name || "Term"}</Text>
          <Text style={styles.meta}>{exam.durationMinutes} minutes · {new Date(exam.startsAt).toLocaleString()}</Text>
          <View style={styles.actions}>
            <Pressable onPress={() => router.push({ pathname: "/(admin)/exam-results", params: { examId: exam._id } })} style={styles.resultsAction}><Text style={styles.resultsText}>View results</Text></Pressable>
            {exam.status === "draft" && (
              <Pressable disabled={busyId === exam._id} onPress={() => void changeStatus(exam, "publish")} style={styles.primaryAction}>
                <Text style={styles.primaryText}>{busyId === exam._id ? "Updating…" : "Publish"}</Text>
              </Pressable>
            )}
            {exam.status === "published" && (
              <Pressable disabled={busyId === exam._id} onPress={() => void changeStatus(exam, "close")} style={styles.secondaryAction}>
                <Text style={styles.secondaryText}>{busyId === exam._id ? "Updating…" : "Close exam"}</Text>
              </Pressable>
            )}
          </View>
        </View>
      )) : (
        <View style={styles.empty}>
          <Text style={styles.examTitle}>No examinations created</Text>
          <Text style={styles.subtitle}>Create examinations in the EduTrack web dashboard for now. Mobile exam creation will be added with academic assessment configuration.</Text>
        </View>
      )}
      <Pressable onPress={() => void load()} style={styles.refresh}><Text style={styles.refreshText}>Refresh examinations</Text></Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 14, padding: 16, marginTop: 13 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  examTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900", flex: 1 },
  status: { textTransform: "capitalize", fontSize: 10, fontWeight: "900", paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8, overflow: "hidden", marginLeft: 8 },
  published: { color: "#166534", backgroundColor: "#DCFCE7" },
  closed: { color: "#475569", backgroundColor: "#E2E8F0" },
  draft: { color: "#92400E", backgroundColor: "#FEF3C7" },
  meta: { color: "#64748B", fontSize: 11, marginTop: 8 },
  actions: { flexDirection: "row", marginTop: 14 },
  createButton: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 18 },
  createText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  resultsAction: { borderWidth: 1, borderColor: "#0B6E99", paddingHorizontal: 12, paddingVertical: 10, borderRadius: 9, marginRight: 8 },
  resultsText: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  primaryAction: { backgroundColor: "#0B6E99", paddingHorizontal: 15, paddingVertical: 10, borderRadius: 9 },
  primaryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  secondaryAction: { borderWidth: 1, borderColor: "#B45309", paddingHorizontal: 15, paddingVertical: 10, borderRadius: 9 },
  secondaryText: { color: "#92400E", fontSize: 12, fontWeight: "900" },
  empty: { backgroundColor: "#FFFFFF", padding: 20, borderRadius: 14, marginTop: 22 },
  refresh: { alignSelf: "center", padding: 13, marginTop: 18 },
  refreshText: { color: "#0B6E99", fontWeight: "800" },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
