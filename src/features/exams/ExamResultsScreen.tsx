import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type AttemptStatus = "submitted" | "in_progress";
type FilterStatus = "all" | AttemptStatus;

type ExamResults = {
  exam: {
    _id: string;
    title: string;
    classId?: { name?: string } | string;
    subjectId?: { name?: string } | string;
  };
  summary: { totalAttempts: number; submitted: number; inProgress: number };
  results: Array<{
    attemptId: string;
    studentId: string | null;
    studentName: string;
    admissionNumber: string;
    status: AttemptStatus;
    score: number | null;
    totalMarks: number;
    percentage: number | null;
    isManuallyAdjusted?: boolean;
    startedAt?: string | null;
    submittedAt?: string | null;
  }>;
};

type SyncReport = {
  syncedCount: number;
  skippedCount: number;
  assessmentKey?: string;
  aggregationMethod?: "average" | "highest" | "selected";
  synced: Array<{
    studentId: string;
    componentKey: string;
    score: number;
    maxScore: number;
    attemptsUsed: number;
  }>;
  skipped: Array<{ studentId: string; reason: string }>;
};

function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[\\s]*[=+\\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function aggregationLabel(method?: SyncReport["aggregationMethod"]) {
  if (method === "highest") return "Highest score";
  if (method === "selected") return "Selected score";
  return "Average score";
}

export function ExamResultsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [data, setData] = useState<ExamResults | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [syncError, setSyncError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("all");
  const [syncing, setSyncing] = useState(false);
  const [syncReport, setSyncReport] = useState<SyncReport | null>(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (!user?.id || !id) return;
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<ExamResults>(
        `/cbt/exams/${encodeURIComponent(id)}/results`,
        { token },
      );
      setData(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load exam results.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id, id]);

  useEffect(() => { void load(); }, [load]);

  const results = data?.results ?? [];
  const filteredResults = useMemo(() => {
    const term = search.trim().toLowerCase();
    return results.filter((item) => {
      const matchesStatus = statusFilter === "all" || item.status === statusFilter;
      const matchesSearch = !term
        || (item.studentName ?? "").toLowerCase().includes(term)
        || (item.admissionNumber ?? "").toLowerCase().includes(term);
      return matchesStatus && matchesSearch;
    });
  }, [results, search, statusFilter]);

  const scoredResults = results.filter(
    (item) => item.status === "submitted" && item.score !== null && item.totalMarks > 0,
  );
  const averagePercentage = scoredResults.length
    ? scoredResults.reduce((sum, item) => sum + (item.percentage ?? 0), 0) / scoredResults.length
    : null;

  async function syncResults() {
    if (!id || syncing || loading || refreshing) return;
    Alert.alert(
      "Synchronize CBT marks?",
      "Only the CBT-linked assessment component will be updated. Other teacher-entered scores are preserved. Published or locked results will be skipped.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Synchronize",
          onPress: () => { void performSync(); },
        },
      ],
    );
  }

  async function performSync() {
    setSyncing(true);
    setSyncError("");
    setSyncReport(null);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const report = await apiRequest<SyncReport>(
        `/cbt/exams/${encodeURIComponent(id)}/sync-results`,
        { method: "POST", token },
      );
      if (
        typeof report.syncedCount !== "number"
        || typeof report.skippedCount !== "number"
      ) {
        throw new Error("The server returned an unexpected synchronization response.");
      }
      setSyncReport({
        syncedCount: report.syncedCount,
        skippedCount: report.skippedCount,
        assessmentKey: report.assessmentKey,
        aggregationMethod: report.aggregationMethod,
        synced: Array.isArray(report.synced) ? report.synced : [],
        skipped: Array.isArray(report.skipped) ? report.skipped : [],
      });
      await load(true);
    } catch (caught) {
      setSyncError(caught instanceof Error ? caught.message : "Unable to synchronize CBT results.");
    } finally {
      setSyncing(false);
    }
  }

  async function exportCsv() {
    if (!data || filteredResults.length === 0 || exporting) return;
    setExporting(true);
    try {
      const headers = [
        "Student Name", "Admission Number", "Status", "Score",
        "Total Marks", "Percentage", "Started At", "Submitted At",
      ];
      const rows = filteredResults.map((item) => [
        item.studentName,
        item.admissionNumber,
        item.status === "submitted" ? "Submitted" : "In progress",
        item.score,
        item.totalMarks,
        item.percentage,
        item.startedAt,
        item.submittedAt,
      ]);
      const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\\r\\n");
      const fileUri = `${FileSystem.cacheDirectory}cbt-results-${id}.csv`;
      await FileSystem.writeAsStringAsync(fileUri, csv, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          mimeType: "text/csv",
          dialogTitle: "Export CBT results",
          UTI: "public.comma-separated-values-text",
        });
      } else {
        await Share.share({ message: csv, title: "CBT results CSV" });
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to export results.");
    } finally {
      setExporting(false);
    }
  }

  const studentNameById = new Map(
    results.filter((item) => item.studentId).map((item) => [String(item.studentId), item.studentName]),
  );

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color="#0B6E99" size="large" /></View>;
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Exam results</Text>
      <Text style={styles.subtitle}>{data?.exam.title || "Examination"}</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!syncError && <Text style={styles.error}>{syncError}</Text>}
      {data && (
        <View style={styles.actionRow}>
          <Pressable disabled={syncing || refreshing} onPress={() => void syncResults()} style={styles.syncButton}>
            <Text style={styles.syncText}>{syncing ? "Synchronizing…" : "Sync CBT marks"}</Text>
          </Pressable>
          <Pressable disabled={exporting || filteredResults.length === 0} onPress={() => void exportCsv()} style={styles.exportButton}>
            <Text style={styles.exportText}>{exporting ? "Preparing…" : "Export CSV"}</Text>
          </Pressable>
        </View>
      )}
      {!!syncReport && (
        <View style={styles.report}>
          <Text style={styles.reportTitle}>Synchronization completed</Text>
          <View style={styles.summary}>
            <Metric label="Synced" value={String(syncReport.syncedCount)} />
            <Metric label="Skipped" value={String(syncReport.skippedCount)} />
          </View>
          {!!syncReport.assessmentKey && <Text style={styles.reportMeta}>Component: {syncReport.assessmentKey}</Text>}
          <Text style={styles.reportMeta}>Aggregation: {aggregationLabel(syncReport.aggregationMethod)}</Text>
          {syncReport.synced.map((item, index) => (
            <View key={`${item.studentId}-${index}`} style={styles.reportItem}>
              <Text style={styles.reportName}>{studentNameById.get(item.studentId) || `Student ${item.studentId}`}</Text>
              <Text style={styles.syncedText}>{item.score} / {item.maxScore} · {item.attemptsUsed} attempt(s)</Text>
            </View>
          ))}
          {syncReport.skipped.map((item, index) => (
            <View key={`${item.studentId}-skip-${index}`} style={styles.skippedItem}>
              <Text style={styles.reportName}>{studentNameById.get(item.studentId) || `Student ${item.studentId}`}</Text>
              <Text style={styles.skippedText}>{item.reason}</Text>
            </View>
          ))}
        </View>
      )}
      {data && (
        <>
          <View style={styles.summary}>
            <Metric label="Attempts" value={String(data.summary.totalAttempts)} />
            <Metric label="Submitted" value={String(data.summary.submitted)} />
            <Metric label="In progress" value={String(data.summary.inProgress)} />
            <Metric label="Average %" value={averagePercentage === null ? "—" : `${averagePercentage.toFixed(1)}%`} />
          </View>
          <Text style={styles.sectionTitle}>Student attempts</Text>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search student name or admission number"
            placeholderTextColor="#94A3B8"
            autoCapitalize="none"
            style={styles.search}
          />
          <View style={styles.filters}>
            {([
              ["all", "All"],
              ["submitted", "Submitted"],
              ["in_progress", "In progress"],
            ] as const).map(([value, label]) => (
              <Pressable key={value} onPress={() => setStatusFilter(value)} style={[styles.filter, statusFilter === value && styles.filterActive]}>
                <Text style={[styles.filterText, statusFilter === value && styles.filterTextActive]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.resultCount}>Showing {filteredResults.length} of {results.length} attempts{refreshing ? " · Refreshing…" : ""}</Text>
          {filteredResults.map((item) => (
            <View key={item.attemptId} style={styles.card}>
              <Text style={styles.student}>{item.studentName || "Unknown student"}</Text>
              <Text style={styles.meta}>{item.admissionNumber || "No admission number"} · {item.status.replace("_", " ")}</Text>
              <Text style={styles.score}>{item.score === null ? "—" : item.score} / {item.totalMarks} {item.percentage !== null ? `· ${item.percentage.toFixed(1)}%` : ""}</Text>
              {item.isManuallyAdjusted && <Text style={styles.adjusted}>Manually adjusted</Text>}
              <Text style={styles.meta}>Started {formatDate(item.startedAt)}</Text>
              <Text style={styles.meta}>Submitted {formatDate(item.submittedAt)}</Text>
              {item.status === "submitted" && (
                <Pressable onPress={() => router.push(`/(admin)/exams/${id}/attempts/${item.attemptId}` as never)} style={styles.reviewButton}>
                  <Text style={styles.reviewText}>Review answers</Text>
                </Pressable>
              )}
            </View>
          ))}
          {!filteredResults.length && <Text style={styles.empty}>No matching attempts. Change the search or status filter.</Text>}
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
  actionRow: { flexDirection: "row", gap: 8, marginTop: 15 },
  syncButton: { flex: 1, backgroundColor: "#0B6E99", borderRadius: 9, padding: 12, alignItems: "center" },
  syncText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  exportButton: { backgroundColor: "#E4F4FA", borderRadius: 9, padding: 12, alignItems: "center" },
  exportText: { color: "#075985", fontSize: 11, fontWeight: "900" },
  summary: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 20 },
  metric: { flexGrow: 1, flexBasis: "22%", backgroundColor: "#FFFFFF", borderRadius: 10, padding: 11, borderWidth: 1, borderColor: "#E2EAF0" },
  metricValue: { color: "#0B6E99", fontSize: 19, fontWeight: "900" },
  metricLabel: { color: "#64748B", fontSize: 9, marginTop: 4 },
  sectionTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900", marginTop: 24 },
  search: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D8E3EB", borderRadius: 10, paddingHorizontal: 13, paddingVertical: 11, marginTop: 12, color: "#1E293B", fontSize: 12 },
  filters: { flexDirection: "row", gap: 8, marginTop: 10, flexWrap: "wrap" },
  filter: { borderRadius: 20, borderWidth: 1, borderColor: "#CBD5E1", paddingHorizontal: 13, paddingVertical: 8, backgroundColor: "#FFFFFF" },
  filterActive: { backgroundColor: "#0B6E99", borderColor: "#0B6E99" },
  filterText: { color: "#475569", fontSize: 10, fontWeight: "700" },
  filterTextActive: { color: "#FFFFFF" },
  resultCount: { color: "#64748B", fontSize: 10, marginTop: 12 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 10 },
  student: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  meta: { color: "#94A3B8", fontSize: 10, marginTop: 5 },
  adjusted: { color: "#166534", fontSize: 9, fontWeight: "900", marginTop: 4 },
  score: { color: "#0B6E99", fontSize: 15, fontWeight: "900", marginTop: 9 },
  reviewButton: { alignSelf: "flex-start", backgroundColor: "#E4F4FA", borderRadius: 8, paddingHorizontal: 11, paddingVertical: 8, marginTop: 12 },
  reviewText: { color: "#075985", fontSize: 10, fontWeight: "900" },
  empty: { color: "#64748B", fontSize: 12, marginTop: 20 },
  report: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#BBE5D0", borderRadius: 12, padding: 13, marginTop: 14 },
  reportTitle: { color: "#166534", fontSize: 14, fontWeight: "900" },
  reportMeta: { color: "#64748B", fontSize: 10, marginTop: 8 },
  reportItem: { borderTopWidth: 1, borderTopColor: "#E2EAF0", paddingTop: 9, marginTop: 9 },
  skippedItem: { borderTopWidth: 1, borderTopColor: "#FDE68A", paddingTop: 9, marginTop: 9 },
  reportName: { color: "#334155", fontSize: 11, fontWeight: "800" },
  syncedText: { color: "#166534", fontSize: 10, marginTop: 3 },
  skippedText: { color: "#92400E", fontSize: 10, marginTop: 3 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
