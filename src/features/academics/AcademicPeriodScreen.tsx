import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type Row = { _id: string; name: string; isCurrent?: boolean; sessionId?: string; startDate?: string; endDate?: string };
type Tab = "sessions" | "terms";

export function AcademicPeriodScreen() {
  const [tab, setTab] = useState<Tab>("sessions");
  const [sessions, setSessions] = useState<Row[]>([]);
  const [terms, setTerms] = useState<Row[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [sessionName, setSessionName] = useState("");
  const [sessionStart, setSessionStart] = useState("");
  const [sessionEnd, setSessionEnd] = useState("");
  const [termName, setTermName] = useState("");
  const [termStart, setTermStart] = useState("");
  const [termEnd, setTermEnd] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const getToken = useCallback(async () => {
    const token = await sessionStorage.getToken();
    if (!token) throw new Error("Please sign in again.");
    return token;
  }, []);

  const loadSessions = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const token = await getToken();
      const rows = await apiRequest<Row[]>("/sessions", { token });
      setSessions(rows);
      const current = rows.find((item) => item.isCurrent) ?? rows[0];
      if (!sessionId && current?._id) setSessionId(current._id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load academic sessions."); }
    finally { setLoading(false); }
  }, [getToken, sessionId]);

  const loadTerms = useCallback(async () => {
    if (!sessionId) { setTerms([]); return; }
    try {
      const token = await getToken();
      setTerms(await apiRequest<Row[]>(`/terms?sessionId=${encodeURIComponent(sessionId)}`, { token }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load terms."); }
  }, [getToken, sessionId]);

  useEffect(() => { void loadSessions(); }, [loadSessions]);
  useEffect(() => { void loadTerms(); }, [loadTerms]);

  async function createSession() {
    if (sessionName.trim().length < 3) { setError("Session name must contain at least three characters."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const token = await getToken();
      const result = await apiRequest<Row>("/sessions", {
        method: "POST", token,
        body: { name: sessionName.trim(), startDate: sessionStart || null, endDate: sessionEnd || null },
      });
      setSessionName(""); setSessionStart(""); setSessionEnd("");
      setSessionId(result._id);
      setMessage("Academic session created.");
      await loadSessions();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to create session."); }
    finally { setSaving(false); }
  }

  async function setCurrentSession(id: string) {
    setSaving(true); setError(""); setMessage("");
    try {
      const token = await getToken();
      await apiRequest(`/sessions/${id}/set-current`, { method: "PATCH", token });
      setSessionId(id); setMessage("Current academic session updated.");
      await loadSessions();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to update current session."); }
    finally { setSaving(false); }
  }

  async function createTerm() {
    if (!sessionId || termName.trim().length < 2) { setError("Select a session and enter a term name."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const token = await getToken();
      await apiRequest("/terms", {
        method: "POST", token,
        body: { sessionId, name: termName.trim(), startDate: termStart || null, endDate: termEnd || null },
      });
      setTermName(""); setTermStart(""); setTermEnd("");
      setMessage("Academic term created.");
      await loadTerms();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to create term."); }
    finally { setSaving(false); }
  }

  async function setCurrentTerm(id: string) {
    setSaving(true); setError(""); setMessage("");
    try {
      const token = await getToken();
      await apiRequest(`/terms/${id}/set-current`, { method: "PATCH", token });
      setMessage("Current academic term updated.");
      await loadTerms();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to update current term."); }
    finally { setSaving(false); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Academic periods</Text>
      <Text style={styles.subtitle}>Set up school sessions and terms. The current academic period is used by results, attendance and report-card workflows.</Text>
      <View style={styles.tabs}>
        {(["sessions", "terms"] as Tab[]).map((value) => <Pressable key={value} onPress={() => { setTab(value); setError(""); setMessage(""); }}><Text style={[styles.tab, tab === value && styles.tabActive]}>{value[0].toUpperCase() + value.slice(1)}</Text></Pressable>)}
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : tab === "sessions" ? (
        <>
          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>Create academic session</Text>
            <Text style={styles.label}>Session name *</Text>
            <TextInput value={sessionName} onChangeText={setSessionName} style={styles.input} placeholder="2026/2027" />
            <Text style={styles.label}>Start date (YYYY-MM-DD)</Text>
            <TextInput value={sessionStart} onChangeText={setSessionStart} style={styles.input} placeholder="2026-09-01" />
            <Text style={styles.label}>End date (YYYY-MM-DD)</Text>
            <TextInput value={sessionEnd} onChangeText={setSessionEnd} style={styles.input} placeholder="2027-07-31" />
            <Pressable disabled={saving} onPress={() => void createSession()} style={styles.submit}><Text style={styles.submitText}>{saving ? "Saving…" : "Create session"}</Text></Pressable>
          </View>
          <Text style={styles.sectionTitle}>Existing sessions</Text>
          {sessions.map((item) => <View key={item._id} style={styles.row}><View style={styles.rowText}><Text style={styles.rowTitle}>{item.name}</Text><Text style={styles.meta}>{item.startDate ? new Date(item.startDate).toLocaleDateString() : "Start date not set"} – {item.endDate ? new Date(item.endDate).toLocaleDateString() : "End date not set"}</Text></View>{item.isCurrent ? <Text style={styles.current}>Current</Text> : <Pressable onPress={() => void setCurrentSession(item._id)}><Text style={styles.action}>Set current</Text></Pressable>}</View>)}
        </>
      ) : (
        <>
          <Text style={styles.label}>Academic session</Text>
          <View style={styles.chips}>{sessions.map((item) => <Pressable key={item._id} onPress={() => setSessionId(item._id)}><Text style={[styles.chip, sessionId === item._id && styles.chipActive]}>{item.name}</Text></Pressable>)}</View>
          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>Create term</Text>
            <Text style={styles.label}>Term name *</Text>
            <TextInput value={termName} onChangeText={setTermName} style={styles.input} placeholder="First Term" />
            <Text style={styles.label}>Start date (YYYY-MM-DD)</Text>
            <TextInput value={termStart} onChangeText={setTermStart} style={styles.input} placeholder="2026-09-01" />
            <Text style={styles.label}>End date (YYYY-MM-DD)</Text>
            <TextInput value={termEnd} onChangeText={setTermEnd} style={styles.input} placeholder="2026-12-18" />
            <Pressable disabled={saving || !sessionId} onPress={() => void createTerm()} style={styles.submit}><Text style={styles.submitText}>{saving ? "Saving…" : "Create term"}</Text></Pressable>
          </View>
          <Text style={styles.sectionTitle}>Terms for selected session</Text>
          {terms.map((item) => <View key={item._id} style={styles.row}><View style={styles.rowText}><Text style={styles.rowTitle}>{item.name}</Text><Text style={styles.meta}>{item.startDate ? new Date(item.startDate).toLocaleDateString() : "Start date not set"} – {item.endDate ? new Date(item.endDate).toLocaleDateString() : "End date not set"}</Text></View>{item.isCurrent ? <Text style={styles.current}>Current</Text> : <Pressable onPress={() => void setCurrentTerm(item._id)}><Text style={styles.action}>Set current</Text></Pressable>}</View>)}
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
  tabs: { flexDirection: "row", gap: 8, marginTop: 20, marginBottom: 10 },
  tab: { color: "#64748B", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingHorizontal: 13, paddingVertical: 10, fontSize: 11, fontWeight: "800" },
  tabActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  panel: { backgroundColor: "#FFFFFF", borderRadius: 14, borderWidth: 1, borderColor: "#E2EAF0", padding: 15, marginTop: 13, marginBottom: 20 },
  sectionTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900", marginTop: 14, marginBottom: 9 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 13, marginBottom: 6 },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 12, color: "#1E293B", fontSize: 13 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, fontSize: 10, fontWeight: "800" },
  chipActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  submit: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 18 },
  submitText: { color: "#FFFFFF", fontWeight: "900", fontSize: 12 },
  row: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 11, padding: 13, marginTop: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rowText: { flex: 1, paddingRight: 10 },
  rowTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  meta: { color: "#64748B", fontSize: 10, marginTop: 4 },
  action: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  current: { color: "#166534", fontSize: 11, fontWeight: "900" },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
