import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

type Item = { _id: string; name: string; isCurrent?: boolean; sessionId?: string | { _id?: string } };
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

function listFrom<T>(value: unknown, key: string): T[] {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === "object" && Array.isArray((value as Record<string, unknown>)[key])) {
    return (value as Record<string, unknown>)[key] as T[];
  }
  return [];
}
function sessionOf(term: Item) {
  return typeof term.sessionId === "object" ? term.sessionId?._id : term.sessionId;
}

export function AdminResultsManagementScreen() {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<Item[]>([]);
  const [terms, setTerms] = useState<Item[]>([]);
  const [classes, setClasses] = useState<Item[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [termId, setTermId] = useState("");
  const [summary, setSummary] = useState<Summary[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [loadingTerms, setLoadingTerms] = useState(false);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const summaryRequestId = useRef(0);

  useEffect(() => {
    let active = true;
    async function loadOptions() {
      setLoadingOptions(true);
      setError("");
      try {
        const token = await sessionStorage.getToken();
        if (!token) throw new Error("Please sign in again.");
        const [sessionResult, classResult] = await Promise.all([
          apiRequest<unknown>("/sessions", { token }),
          apiRequest<unknown>("/classes", { token }),
        ]);
        if (!active) return;
        const sessionRows = listFrom<Item>(sessionResult, "sessions");
        const classRows = listFrom<Item>(classResult, "classes");
        setSessions(sessionRows);
        setClasses(classRows);
        const current = sessionRows.find((item) => item.isCurrent) ?? sessionRows[0];
        setSessionId(current?._id ?? "");
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "Unable to load academic sessions and classes.");
      } finally {
        if (active) setLoadingOptions(false);
      }
    }
    if (user?.id) void loadOptions();
    return () => { active = false; summaryRequestId.current += 1; };
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    summaryRequestId.current += 1;
    setTerms([]);
    setTermId("");
    setSummary([]);
    setOverview(null);
    setMessage("");
    if (!sessionId) {
      setLoadingTerms(false);
      return () => { active = false; };
    }
    async function loadTerms() {
      setLoadingTerms(true);
      setError("");
      try {
        const token = await sessionStorage.getToken();
        if (!token) throw new Error("Please sign in again.");
        const result = await apiRequest<unknown>(`/terms?sessionId=${encodeURIComponent(sessionId)}`, { token });
        if (!active) return;
        const rows = listFrom<Item>(result, "terms").filter((term) => {
          const owner = sessionOf(term);
          return !owner || String(owner) === sessionId;
        });
        setTerms(rows);
        const current = rows.find((term) => term.isCurrent) ?? rows[0];
        setTermId(current?._id ?? "");
        if (!rows.length) setError("No academic terms are configured for this session. Add a term in Academic Periods before managing results.");
      } catch (caught) {
        if (active) {
          setTerms([]);
          setTermId("");
          setError(caught instanceof Error ? caught.message : "Unable to load terms for the selected session.");
        }
      } finally {
        if (active) setLoadingTerms(false);
      }
    }
    void loadTerms();
    return () => { active = false; };
  }, [sessionId]);

  const loadSummary = useCallback(async (selectedSessionId = sessionId, selectedTermId = termId) => {
    const requestId = ++summaryRequestId.current;
    if (!selectedSessionId || !selectedTermId || !terms.some((term) => term._id === selectedTermId)) {
      setSummary([]);
      setOverview(null);
      setLoadingSummary(false);
      return;
    }
    setLoadingSummary(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const query = `sessionId=${encodeURIComponent(selectedSessionId)}&termId=${encodeURIComponent(selectedTermId)}`;
      const [rows, metrics] = await Promise.all([
        apiRequest<unknown>(`/results/admin/summary?${query}`, { token }),
        apiRequest<Overview>(`/results/admin/overview?${query}`, { token }),
      ]);
      if (requestId !== summaryRequestId.current) return;
      setSummary(listFrom<Summary>(rows, "summary"));
      setOverview(metrics);
    } catch (caught) {
      if (requestId === summaryRequestId.current) {
        setSummary([]);
        setOverview(null);
        setError(caught instanceof Error ? caught.message : "Unable to load results for this academic period.");
      }
    } finally {
      if (requestId === summaryRequestId.current) setLoadingSummary(false);
    }
  }, [sessionId, termId, terms]);

  useEffect(() => {
    if (!loadingTerms && sessionId && termId && terms.some((term) => term._id === termId)) {
      void loadSummary(sessionId, termId);
    } else {
      summaryRequestId.current += 1;
      setSummary([]);
      setOverview(null);
      setLoadingSummary(false);
    }
    return () => { summaryRequestId.current += 1; };
  }, [sessionId, termId, terms, loadingTerms, loadSummary]);

  const selectedSession = sessions.find((item) => item._id === sessionId);
  const selectedTerm = terms.find((item) => item._id === termId);
  const rows = useMemo(() => classes.map((item) => summary.find((row) => row.classId === item._id) ?? ({
    classId: item._id, className: item.name, draft: 0, generated: 0, published: 0, locked: 0, totalResults: 0, progress: 0,
  })), [classes, summary]);
  const periodReady = Boolean(sessionId && termId && selectedTerm && !loadingTerms);

  async function performAction(classId: string, action: "generate" | "publish" | "lock" | "unlock") {
    const selected = { sessionId, termId };
    setBusyId(classId);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(`/results/admin/${action}`, {
        method: "POST", token, body: { classId, ...selected },
      });
      if (selected.sessionId !== sessionId || selected.termId !== termId) return;
      setMessage(`${action[0].toUpperCase() + action.slice(1)} action completed for ${rows.find((row) => row.classId === classId)?.className ?? "class"}.`);
      await loadSummary(selected.sessionId, selected.termId);
    } catch (caught) {
      if (selected.sessionId === sessionId && selected.termId === termId) {
        setError(caught instanceof Error ? caught.message : `Unable to ${action} results.`);
      }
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

  if (loadingOptions) {
    return <View style={styles.center}><ActivityIndicator size="large" color="#0B6E99" /><Text style={styles.muted}>Loading results workspace…</Text></View>;
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Results management</Text>
      <Text style={styles.subtitle}>Monitor class progress, confirm the academic period, and generate, publish or lock results.</Text>

      <View style={styles.periodPanel}>
        <Text style={styles.sectionTitle}>Academic period</Text>
        <Text style={styles.label}>Session</Text>
        <View style={styles.choices}>
          {sessions.map((item) => (
            <Pressable key={item._id} disabled={Boolean(busyId)} onPress={() => setSessionId(item._id)} style={[styles.choice, sessionId === item._id && styles.choiceActive]}>
              <Text style={[styles.choiceText, sessionId === item._id && styles.choiceTextActive]}>{item.name}{item.isCurrent ? " · Current" : ""}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.termHeading}>
          <Text style={styles.label}>Term</Text>
          {loadingTerms && <ActivityIndicator size="small" color="#0B6E99" />}
        </View>
        <View style={styles.choices}>
          {terms.map((item) => (
            <Pressable key={item._id} disabled={Boolean(busyId)} onPress={() => setTermId(item._id)} style={[styles.choice, termId === item._id && styles.choiceActive]}>
              <Text style={[styles.choiceText, termId === item._id && styles.choiceTextActive]}>{item.name}{item.isCurrent ? " · Current" : ""}</Text>
            </Pressable>
          ))}
          {!loadingTerms && sessionId && !terms.length && <Text style={styles.emptyInline}>No terms available for this session.</Text>}
        </View>
        <View style={styles.periodSummary}>
          <Text style={styles.periodSummaryLabel}>Currently viewing</Text>
          <Text style={styles.periodSummaryValue}>{selectedSession?.name ?? "No session"}  ·  {selectedTerm?.name ?? (loadingTerms ? "Loading term…" : "No term selected")}</Text>
        </View>
      </View>

      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      <View style={styles.sectionHeader}>
        <View><Text style={styles.sectionTitle}>Results overview</Text><Text style={styles.sectionHint}>Totals for the selected session and term</Text></View>
        <Pressable disabled={!periodReady || loadingSummary} onPress={() => void loadSummary()}><Text style={styles.refresh}>{loadingSummary ? "Loading…" : "Refresh"}</Text></Pressable>
      </View>
      {!periodReady ? (
        <View style={styles.empty}><Text style={styles.emptyTitle}>{loadingTerms ? "Checking term availability" : "Select a valid academic period"}</Text><Text style={styles.muted}>{loadingTerms ? "Loading terms for the selected session…" : "Results are shown only when a term exists in the selected session."}</Text></View>
      ) : loadingSummary && !overview ? (
        <View style={styles.empty}><ActivityIndicator color="#0B6E99" /><Text style={styles.muted}>Loading result overview…</Text></View>
      ) : overview ? (
        <View style={styles.overviewGrid}>
          <Metric label="Total results" value={overview.totalResults ?? 0} />
          <Metric label="Students" value={overview.totalStudents ?? 0} />
          <Metric label="Published" value={overview.publishedResults ?? 0} />
          <Metric label="Locked" value={overview.lockedResults ?? 0} />
          <Metric label="Average score" value={Number(overview.averageScore ?? 0).toFixed(2)} />
        </View>
      ) : <View style={styles.empty}><Text style={styles.emptyTitle}>No overview data</Text><Text style={styles.muted}>No result overview is available for this academic period.</Text></View>}

      <View style={styles.sectionHeader}>
        <View><Text style={styles.sectionTitle}>Class progress</Text><Text style={styles.sectionHint}>Generation and publication status by class</Text></View>
        <Text style={styles.classCount}>{rows.length} classes</Text>
      </View>
      {!periodReady ? (
        <View style={styles.empty}><Text style={styles.muted}>Choose a session and available term to manage class results.</Text></View>
      ) : loadingSummary && !summary.length ? (
        <View style={styles.empty}><ActivityIndicator color="#0B6E99" /><Text style={styles.muted}>Loading class progress…</Text></View>
      ) : rows.length === 0 ? (
        <View style={styles.empty}><Text style={styles.emptyTitle}>No classes found</Text><Text style={styles.muted}>Create or import classes before managing results.</Text></View>
      ) : rows.map((row) => {
        const progress = Math.max(0, Math.min(100, Number(row.progress) || 0));
        return (
          <View key={row.classId} style={styles.card}>
            <View style={styles.cardTop}><Text style={styles.className}>{row.className}</Text><Text style={styles.progressLabel}>{progress}% complete</Text></View>
            <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${progress}%` }]} /></View>
            <Text style={styles.meta}>{row.totalResults} result records</Text>
            <View style={styles.counts}>
              <Count label="Draft" value={row.draft} />
              <Count label="Generated" value={row.generated} />
              <Count label="Published" value={row.published} />
              <Count label="Locked" value={row.locked} />
            </View>
            <View style={styles.actions}>
              {(["generate", "publish", "lock", "unlock"] as const).map((action) => (
                <Pressable key={action} disabled={Boolean(busyId)} onPress={() => confirmAction(row.classId, action)} style={[styles.action, action === "publish" && styles.actionPrimary, Boolean(busyId) && styles.disabled]}>
                  <Text style={[styles.actionText, action === "publish" && styles.actionPrimaryText]}>{busyId === row.classId ? "Working…" : action[0].toUpperCase() + action.slice(1)}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return <View style={styles.metricCard}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
}
function Count({ label, value }: { label: string; value: number }) {
  return <View style={styles.count}><Text style={styles.countValue}>{value ?? 0}</Text><Text style={styles.countLabel}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 18, paddingTop: 28, paddingBottom: 48 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB", gap: 10 },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 14 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6, marginBottom: 18 },
  periodPanel: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DCE6EE", borderRadius: 16, padding: 15 },
  sectionTitle: { color: "#142B3A", fontSize: 16, fontWeight: "900" },
  label: { color: "#475569", fontSize: 11, fontWeight: "900", marginTop: 14, marginBottom: 8 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { backgroundColor: "#F7FAFC", borderWidth: 1, borderColor: "#DCE6EE", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 9 },
  choiceActive: { backgroundColor: "#0B6E99", borderColor: "#0B6E99" },
  choiceText: { color: "#36546A", fontSize: 11, fontWeight: "800" },
  choiceTextActive: { color: "#FFFFFF" },
  termHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  emptyInline: { color: "#B45309", fontSize: 11, paddingVertical: 8 },
  periodSummary: { backgroundColor: "#EFF7FB", borderRadius: 11, padding: 12, marginTop: 16 },
  periodSummaryLabel: { color: "#64748B", fontSize: 9, fontWeight: "900", textTransform: "uppercase" },
  periodSummaryValue: { color: "#075985", fontSize: 12, fontWeight: "900", marginTop: 5 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 11, marginTop: 12, fontSize: 11, lineHeight: 16 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 11, marginTop: 12, fontSize: 11 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 24, marginBottom: 10 },
  sectionHint: { color: "#94A3B8", fontSize: 10, marginTop: 4 },
  refresh: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  classCount: { color: "#64748B", fontSize: 10, fontWeight: "800" },
  overviewGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  metricCard: { width: "31%", flexGrow: 1, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 12, minHeight: 82 },
  metricValue: { color: "#0B6E99", fontSize: 21, fontWeight: "900" },
  metricLabel: { color: "#64748B", fontSize: 9, fontWeight: "800", marginTop: 5 },
  empty: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 17, alignItems: "center", gap: 8 },
  emptyTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  muted: { color: "#64748B", fontSize: 11, lineHeight: 17, textAlign: "center" },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 14, padding: 14, marginTop: 9 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  className: { color: "#1E293B", fontSize: 14, fontWeight: "900", flex: 1 },
  progressLabel: { color: "#075985", fontSize: 10, fontWeight: "900" },
  progressTrack: { height: 7, backgroundColor: "#E8EEF3", borderRadius: 10, overflow: "hidden", marginTop: 12 },
  progressFill: { height: 7, backgroundColor: "#0B6E99", borderRadius: 10 },
  meta: { color: "#94A3B8", fontSize: 10, marginTop: 7 },
  counts: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 12 },
  count: { backgroundColor: "#F1F5F9", borderRadius: 9, paddingHorizontal: 9, paddingVertical: 7, minWidth: "22%" },
  countValue: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  countLabel: { color: "#64748B", fontSize: 8, fontWeight: "700", marginTop: 2 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 14 },
  action: { backgroundColor: "#E8F1F7", borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9 },
  actionPrimary: { backgroundColor: "#0B6E99" },
  actionText: { color: "#075985", fontSize: 10, fontWeight: "900" },
  actionPrimaryText: { color: "#FFFFFF" },
  disabled: { opacity: 0.45 },
});
