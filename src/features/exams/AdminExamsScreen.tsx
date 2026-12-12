import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { useRouter } from "expo-router";

type ExamStatus = "draft" | "published" | "closed";
type StatusFilter = "all" | ExamStatus;

type ExamItem = {
  _id: string;
  title: string;
  instructions?: string;
  status: ExamStatus;
  durationMinutes: number;
  startsAt: string;
  endsAt: string;
  questions?: Array<{ _id?: string }>;
  classId?: { name?: string };
  subjectId?: { name?: string };
  sessionId?: { name?: string };
  termId?: { name?: string };
};

export function AdminExamsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<ExamItem[]>("/cbt/exams", { token });
      setExams(Array.isArray(result) ? result : []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load exams.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  const filteredExams = useMemo(() => {
    const query = search.trim().toLowerCase();
    return exams.filter((exam) => {
      const matchesStatus = statusFilter === "all" || exam.status === statusFilter;
      const matchesSearch = !query || [
        exam.title,
        exam.classId?.name,
        exam.subjectId?.name,
      ].some((value) => value?.toLowerCase().includes(query));
      return matchesStatus && matchesSearch;
    });
  }, [exams, search, statusFilter]);

  const counts = useMemo(() => ({
    all: exams.length,
    draft: exams.filter((exam) => exam.status === "draft").length,
    published: exams.filter((exam) => exam.status === "published").length,
    closed: exams.filter((exam) => exam.status === "closed").length,
  }), [exams]);

  async function changeStatus(exam: ExamItem, action: "publish" | "close") {
    setBusyId(exam._id);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<{ message?: string }>(`/cbt/exams/${encodeURIComponent(exam._id)}/${action}`, {
        method: "PATCH",
        token,
      });
      setMessage(result?.message ?? (action === "publish" ? "Exam published successfully." : "Exam closed successfully."));
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update exam.");
    } finally {
      setBusyId("");
    }
  }

  function confirmStatusChange(exam: ExamItem, action: "publish" | "close") {
    const title = action === "publish" ? "Publish examination?" : "Close examination?";
    const description = action === "publish"
      ? `Publish "${exam.title}" for students? Students will be able to access it according to its schedule.`
      : `Close "${exam.title}"? Students may no longer be able to continue the exam.`;
    Alert.alert(title, description, [
      { text: "Cancel", style: "cancel" },
      { text: action === "publish" ? "Publish" : "Close exam", style: action === "close" ? "destructive" : "default", onPress: () => void changeStatus(exam, action) },
    ]);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>CBT management</Text>
      <Text style={styles.subtitle}>Create examinations, schedule assessments, publish them for students, and review submitted results.</Text>

      <View style={styles.metrics}>
        {([
          ["All exams", counts.all, "all"],
          ["Drafts", counts.draft, "draft"],
          ["Published", counts.published, "published"],
          ["Closed", counts.closed, "closed"],
        ] as const).map(([label, count, key]) => (
          <Pressable key={key} onPress={() => setStatusFilter(key)} style={[styles.metric, statusFilter === key && styles.metricActive]}>
            <Text style={styles.metricValue}>{count}</Text>
            <Text style={styles.metricLabel}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search by exam, class, or subject"
        placeholderTextColor="#94A3B8"
        accessibilityLabel="Search examinations"
        returnKeyType="search"
        style={styles.search}
      />
      <View style={styles.filters}>
        {(["all", "draft", "published", "closed"] as const).map((status) => (
          <Pressable key={status} onPress={() => setStatusFilter(status)} style={[styles.filter, statusFilter === status && styles.filterActive]}>
            <Text style={[styles.filterText, statusFilter === status && styles.filterTextActive]}>{status === "all" ? "All statuses" : status}</Text>
          </Pressable>
        ))}
      </View>

      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 32 }} /> : filteredExams.length ? filteredExams.map((exam) => (
        <View key={exam._id} style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.examTitle}>{exam.title}</Text>
            <Text style={[styles.status, exam.status === "published" ? styles.published : exam.status === "closed" ? styles.closed : styles.draft]}>{exam.status}</Text>
          </View>
          <Text style={styles.meta}>Class: {exam.classId?.name || "—"} · Subject: {exam.subjectId?.name || "—"}</Text>
          <Text style={styles.meta}>{exam.sessionId?.name || "Session"} · {exam.termId?.name || "Term"}</Text>
          <View style={styles.details}>
            <Text style={styles.meta}>Questions: {exam.questions?.length ?? 0}</Text>
            <Text style={styles.meta}>Duration: {exam.durationMinutes} minutes</Text>
            <Text style={styles.meta}>Starts: {formatDate(exam.startsAt)}</Text>
            <Text style={styles.meta}>Ends: {formatDate(exam.endsAt)}</Text>
          </View>
          <View style={styles.actions}>
            <Pressable onPress={() => router.push(`/(admin)/exams/${exam._id}/results` as never)} style={styles.resultsAction}>
              <Text style={styles.resultsText}>View results</Text>
            </Pressable>
            {exam.status === "draft" && (
              <Pressable onPress={() => router.push({ pathname: "/(admin)/create-exam", params: { examId: exam._id } } as never)} style={styles.secondaryAction}>
                <Text style={styles.secondaryText}>Edit draft</Text>
              </Pressable>
            )}
            {exam.status === "draft" && (
              <Pressable disabled={busyId === exam._id} onPress={() => confirmStatusChange(exam, "publish")} style={styles.primaryAction}>
                <Text style={styles.primaryText}>{busyId === exam._id ? "Updating…" : "Publish"}</Text>
              </Pressable>
            )}
            {exam.status === "published" && (
              <Pressable disabled={busyId === exam._id} onPress={() => confirmStatusChange(exam, "close")} style={styles.secondaryAction}>
                <Text style={styles.secondaryText}>{busyId === exam._id ? "Updating…" : "Close exam"}</Text>
              </Pressable>
            )}
          </View>
        </View>
      )) : (
        <View style={styles.empty}>
          <Text style={styles.examTitle}>{exams.length ? "No matching examinations" : "No examinations created"}</Text>
          <Text style={styles.subtitle}>{exams.length ? "Try another search term or status filter." : "Create a CBT examination from the Create exam shortcut on your dashboard."}</Text>
        </View>
      )}
      <Pressable onPress={() => void load()} disabled={loading} style={styles.refresh}><Text style={styles.refreshText}>{loading ? "Refreshing…" : "Refresh examinations"}</Text></Pressable>
    </ScrollView>
  );
}

function formatDate(value?: string) {
  if (!value || Number.isNaN(Date.parse(value))) return "Not scheduled";
  return new Date(value).toLocaleString();
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 20 },
  metric: { flexGrow: 1, flexBasis: "46%", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 11, padding: 12 },
  metricActive: { borderColor: "#0B6E99", backgroundColor: "#EAF6FA" },
  metricValue: { color: "#0B6E99", fontSize: 22, fontWeight: "900" },
  metricLabel: { color: "#64748B", fontSize: 10, marginTop: 4 },
  search: { minHeight: 44, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DCE6EE", borderRadius: 10, paddingHorizontal: 12, marginTop: 16, color: "#1E293B", fontSize: 13 },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 10 },
  filter: { borderWidth: 1, borderColor: "#DCE6EE", borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7 },
  filterActive: { backgroundColor: "#0B6E99", borderColor: "#0B6E99" },
  filterText: { color: "#64748B", fontSize: 10, fontWeight: "700", textTransform: "capitalize" },
  filterTextActive: { color: "#FFFFFF" },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 14, padding: 16, marginTop: 13 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  examTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900", flex: 1 },
  status: { textTransform: "capitalize", fontSize: 10, fontWeight: "900", paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8, overflow: "hidden", marginLeft: 8 },
  published: { color: "#166534", backgroundColor: "#DCFCE7" },
  closed: { color: "#475569", backgroundColor: "#E2E8F0" },
  draft: { color: "#92400A", backgroundColor: "#FEF3C7" },
  details: { flexDirection: "row", flexWrap: "wrap", columnGap: 15 },
  meta: { color: "#64748B", fontSize: 11, marginTop: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  resultsAction: { backgroundColor: "#E4F4FA", paddingHorizontal: 12, paddingVertical: 10, borderRadius: 9 },
  resultsText: { color: "#075985", fontSize: 10, fontWeight: "900" },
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
