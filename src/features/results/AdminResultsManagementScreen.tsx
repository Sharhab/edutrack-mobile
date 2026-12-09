import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type Item = { _id: string; name: string; isCurrent?: boolean; sessionId?: string };
type Overview = {
  totalResults: number;
  totalStudents: number;
  publishedResults: number;
  lockedResults: number;
  averageScore: number;
};
type Summary = {
  classId: string;
  className: string;
  draft: number;
  generated: number;
  published: number;
  locked: number;
  totalResults: number;
  progress: number;
};

export function AdminResultsManagementScreen() {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<Item[]>([]);
  const [terms, setTerms] = useState<Item[]>([]);
  const [classes, setClasses] = useState<Item[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [termId, setTermId] = useState("");
  const [summary, setSummary] = useState<Summary[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadOptions = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [sessionRows, termRows, classRows] = await Promise.all([
        apiRequest<Item[]>("/sessions", { token }),
        apiRequest<Item[]>("/terms", { token }),
        apiRequest<Item[]>("/classes", { token }),
      ]);
      setSessions(sessionRows);
      setTerms(termRows);
      setClasses(classRows);
      const currentSession = sessionRows.find((item) => item.isCurrent) ?? sessionRows[0];
      const currentTerm = termRows.find((item) => item.isCurrent && (!item.sessionId || item.sessionId === currentSession?._id))
        ?? termRows.find((item) => !item.sessionId || item.sessionId === currentSession?._id)
        ?? termRows[0];
      setSessionId(currentSession?._id ?? "");
      setTermId(currentTerm?._id ?? "");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load academic periods.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  const loadSummary = useCallback(async () => {
    if (!sessionId || !termId) return;
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const query = `sessionId=${encodeURIComponent(sessionId)}&termId=${encodeURIComponent(termId)}`;
      const [result, overviewResult] = await Promise.all([
        apiRequest<Summary[]>(`/results/admin/summary?${query}`, { token }),
        apiRequest<Overview>(`/results/admin/overview?${query}`, { token }),
      ]);
      setSummary(result);
      setOverview(overviewResult);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load result summary.");
    }
  }, [sessionId, termId]);

  useEffect(() => { void loadOptions(); }, [loadOptions]);
  useEffect(() => { if (!loading) void loadSummary(); }, [loading, loadSummary]);

  async function performAction(classId: string, action: "generate" | "publish" | "lock" | "unlock") {
    setBusyId(classId);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(`/results/admin/${action}`, {
        method: "POST",
        token,
        body: { classId, sessionId, termId },
      });
      setMessage(`${action[0].toUpperCase() + action.slice(1)} action completed.`);
      await loadSummary();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : `Unable to ${action} results.`);
    } finally {
      setBusyId("");
    }
  }

  function confirmAction(classId: string, action: "generate" | "publish" | "lock" | "unlock") {
    const labels = {
      generate: "Generate result totals for this class?",
      publish: "Publish results? Students and parents may be able to view them.",
      lock: "Lock results? They cannot be edited until an administrator unlocks them.",
      unlock: "Unlock results for editing?",
    };
    Alert.alert("Confirm result action", labels[action], [
      { text: "Cancel", style: "cancel" },
      { text: "Continue", style: action === "lock" ? "destructive" : "default", onPress: () => void performAction(classId, action) },
    ]);
  }

  const rows = classes.map((item) => summary.find((row) => row.classId === item._id) ?? {
    classId: item._id,
    className: item.name,
    draft: 0,
    generated: 0,
    published: 0,
    locked: 0,
    totalResults: 0,
    progress: 0,
  });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Results management</Text>
      <Text style={styles.subtitle}>Generate, publish, lock or unlock class results for an academic period.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      {overview && (
        <View style={styles.overviewGrid}>
          <Metric label="Total results" value={overview.totalResults} />
          <Metric label="Students" value={overview.totalStudents} />
          <Metric label="Published" value={overview.publishedResults} />
          <Metric label="Locked" value={overview.lockedResults} />
          <Metric label="Average score" value={Number(overview.averageScore ?? 0).toFixed(1)} />
        </View>
      )}

      <Text style={styles.label}>Academic session</Text>
      <View style={styles.choices}>
        {sessions.map((item) => (
          <Pressable key={item._id} onPress={() => {
            setSessionId(item._id);
            const nextTerm = terms.find((term) => term.isCurrent && (!term.sessionId || term.sessionId === item._id))
              ?? terms.find((term) => !term.sessionId || term.sessionId === item._id);
            setTermId(nextTerm?._id ?? "");
          }}>
            <Text style={[styles.choice, sessionId === item._id && styles.choiceActive]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>Term</Text>
      <View style={styles.choices}>
        {terms.filter((item) => !item.sessionId || item.sessionId === sessionId).map((item) => (
          <Pressable key={item._id} onPress={() => setTermId(item._id)}>
            <Text style={[styles.choice, termId === item._id && styles.choiceActive]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Class result status</Text>
        <Pressable onPress={() => void loadSummary()}><Text style={styles.refresh}>Refresh</Text></Pressable>
      </View>
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 25 }} /> : rows.map((row) => (
        <View key={row.classId} style={styles.card}>
          <Text style={styles.className}>{row.className}</Text>
          <Text style={styles.meta}>{row.totalResults} result records · {row.progress}% generated or published</Text>
          <View style={styles.counts}>
            <Text style={styles.count}>Draft {row.draft}</Text>
            <Text style={styles.count}>Generated {row.generated}</Text>
            <Text style={styles.count}>Published {row.published}</Text>
            <Text style={styles.count}>Locked {row.locked}</Text>
          </View>
          <View style={styles.actions}>
            <Action label="Generate" onPress={() => confirmAction(row.classId, "generate")} disabled={busyId === row.classId} />
            <Action label="Publish" onPress={() => confirmAction(row.classId, "publish")} disabled={busyId === row.classId} />
            <Action label="Lock" onPress={() => confirmAction(row.classId, "lock")} disabled={busyId === row.classId} />
            <Action label="Unlock" onPress={() => confirmAction(row.classId, "unlock")} disabled={busyId === row.classId} />
          </View>
          {busyId === row.classId && <Text style={styles.meta}>Processing…</Text>}
        </View>
      ))}
    </ScrollView>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={styles.metricCard}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

function Action({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} style={[styles.action, disabled && styles.disabled]}>
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  overviewGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 18 },
  metricCard: { minWidth: "30%", flexGrow: 1, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 11, padding: 12 },
  metricLabel: { color: "#64748B", fontSize: 10, fontWeight: "700" },
  metricValue: { color: "#142B3A", fontSize: 21, fontWeight: "900", marginTop: 5 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 18, marginBottom: 8 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9, fontSize: 11, fontWeight: "700" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 25, marginBottom: 10 },
  sectionTitle: { color: "#142B3A", fontSize: 16, fontWeight: "900" },
  refresh: { color: "#0B6E99", fontSize: 11, fontWeight: "800" },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 14, marginTop: 9 },
  className: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  meta: { color: "#94A3B8", fontSize: 10, marginTop: 5 },
  counts: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 11 },
  count: { color: "#475569", backgroundColor: "#F1F5F9", paddingHorizontal: 8, paddingVertical: 6, borderRadius: 7, fontSize: 9, fontWeight: "800" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 13 },
  action: { backgroundColor: "#E6F4FA", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  actionText: { color: "#075985", fontSize: 10, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
