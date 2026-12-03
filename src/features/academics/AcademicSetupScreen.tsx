import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type Row = Record<string, unknown> & { _id: string };
type Tab = "subjects" | "sessions" | "terms";

export function AcademicSetupScreen() {
  const [tab, setTab] = useState<Tab>("subjects");
  const [subjects, setSubjects] = useState<Row[]>([]);
  const [sessions, setSessions] = useState<Row[]>([]);
  const [terms, setTerms] = useState<Row[]>([]);
  const [classes, setClasses] = useState<Row[]>([]);
  const [selectedSession, setSelectedSession] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [subjectCode, setSubjectCode] = useState("");
  const [subjectCategory, setSubjectCategory] = useState("general");
  const [subjectClasses, setSubjectClasses] = useState<string[]>([]);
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

  const token = useCallback(async () => {
    const value = await sessionStorage.getToken();
    if (!value) throw new Error("Please sign in again.");
    return value;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const auth = await token();
      const [subjectRows, sessionRows, classRows] = await Promise.all([
        apiRequest<Row[]>("/subjects", { token: auth }),
        apiRequest<Row[]>("/sessions", { token: auth }),
        apiRequest<Row[]>("/classes", { token: auth }),
      ]);
      setSubjects(subjectRows);
      setSessions(sessionRows);
      setClasses(classRows);
      const current = sessionRows.find((row) => row.isCurrent) ?? sessionRows[0];
      if (!selectedSession && current?._id) setSelectedSession(current._id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load academic setup.");
    } finally {
      setLoading(false);
    }
  }, [token, selectedSession]);

  const loadTerms = useCallback(async (sessionId: string) => {
    if (!sessionId) { setTerms([]); return; }
    try {
      const auth = await token();
      setTerms(await apiRequest<Row[]>(`/terms?sessionId=${encodeURIComponent(sessionId)}`, { token: auth }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load terms.");
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void loadTerms(selectedSession); }, [loadTerms, selectedSession]);

  function toggleClass(id: string) {
    setSubjectClasses((current) => current.includes(id) ? current.filter((v) => v !== id) : [...current, id]);
  }

  async function createSubject() {
    if (subjectName.trim().length < 2) { setError("Enter a subject name."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const auth = await token();
      await apiRequest("/subjects", {
        method: "POST", token: auth,
        body: { name: subjectName.trim(), code: subjectCode.trim(), category: subjectCategory, classIds: subjectClasses, isActive: true },
      });
      setSubjectName(""); setSubjectCode(""); setSubjectClasses([]);
      setMessage("Subject created.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to create subject."); }
    finally { setSaving(false); }
  }

  async function deleteSubject(row: Row) {
    Alert.alert("Delete subject?", `Delete ${String(row.name ?? "this subject")}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => { void (async () => {
        try { const auth = await token(); await apiRequest(`/subjects/${row._id}`, { method: "DELETE", token: auth }); await load(); }
        catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to delete subject."); }
      })(); } },
    ]);
  }

  async function createSession() {
    if (sessionName.trim().length < 3) { setError("Session name must contain at least 3 characters."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const auth = await token();
      const result = await apiRequest<Row>("/sessions", {
        method: "POST", token: auth,
        body: { name: sessionName.trim(), startDate: sessionStart || null, endDate: sessionEnd || null },
      });
      setSessionName(""); setSessionStart(""); setSessionEnd("");
      setSelectedSession(result._id);
      setMessage("Academic session created.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to create session."); }
    finally { setSaving(false); }
  }

  async function makeSessionCurrent(id: string) {
    setSaving(true); setError(""); setMessage("");
    try { const auth = await token(); await apiRequest(`/sessions/${id}/set-current`, { method: "PATCH", token: auth }); setSelectedSession(id); setMessage("Current academic session updated."); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to set current session."); }
    finally { setSaving(false); }
  }

  async function createTerm() {
    if (!selectedSession) { setError("Create or select an academic session first."); return; }
    if (termName.trim().length < 2) { setError("Enter a term name."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const auth = await token();
      await apiRequest("/terms", {
        method: "POST", token: auth,
        body: { sessionId: selectedSession, name: termName.trim(), startDate: termStart || null, endDate: termEnd || null },
      });
      setTermName(""); setTermStart(""); setTermEnd("");
      setMessage("Academic term created.");
      await loadTerms(selectedSession);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to create term."); }
    finally { setSaving(false); }
  }

  async function makeTermCurrent(id: string) {
    setSaving(true); setError(""); setMessage("");
    try { const auth = await token(); await apiRequest(`/terms/${id}/set-current`, { method: "PATCH", token: auth }); setMessage("Current academic term updated."); await loadTerms(selectedSession); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to set current term."); }
    finally { setSaving(false); }
  }

  async function saveTermDates(row: Row) {
    const startDate = String(row.startDate ?? "");
    const endDate = String(row.endDate ?? "");
    setSaving(true); setError(""); setMessage("");
    try {
      const auth = await token();
      await apiRequest(`/terms/${row._id}`, { method: "PATCH", token: auth, body: { startDate: startDate || null, endDate: endDate || null } });
      setMessage("Term dates updated.");
      await loadTerms(selectedSession);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to update term dates."); }
    finally { setSaving(false); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Academic setup</Text>
      <Text style={styles.subtitle}>Manage subjects, academic sessions and terms for your school.</Text>
      <View style={styles.tabs}>
        {(["subjects", "sessions", "terms"] as Tab[]).map((value) => (
          <Pressable key={value} onPress={() => { setTab(value); setError(""); setMessage(""); }}><Text style={[styles.tab, tab === value && styles.tabActive]}>{value[0].toUpperCase() + value.slice(1)}</Text></Pressable>
        ))}
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 35 }} /> : (
        <>
          {tab === "subjects" && (
            <>
              <View style={styles.panel}>
                <Text style={styles.sectionTitle}>Create subject</Text>
                <Text style={styles.label}>Subject name *</Text>
                <TextInput value={subjectName} onChangeText={setSubjectName} style={styles.input} placeholder="e.g. Mathematics" />
                <Text style={styles.label}>Subject code</Text>
                <TextInput value={subjectCode} onChangeText={setSubjectCode} style={styles.input} placeholder="e.g. MTH" />
                <Text style={styles.label}>Category</Text>
                <View style={styles.chips}>{["general", "core", "science", "commercial", "arts", "vocational", "elective"].map((v) => <Pressable key={v} onPress={() => setSubjectCategory(v)}><Text style={[styles.chip, subjectCategory === v && styles.chipActive]}>{v}</Text></Pressable>)}</View>
                <Text style={styles.label}>Assign to classes</Text>
                <View style={styles.chips}>{classes.map((row) => <Pressable key={row._id} onPress={() => toggleClass(row._id)}><Text style={[styles.chip, subjectClasses.includes(row._id) && styles.chipActive]}>{String(row.name)}</Text></Pressable>)}</View>
                <Pressable disabled={saving} onPress={() => void createSubject()} style={styles.submit}><Text style={styles.submitText}>{saving ? "Saving…" : "Create subject"}</Text></Pressable>
              </View>
              <Text style={styles.sectionTitle}>Existing subjects ({subjects.length})</Text>
              {subjects.map((row) => <View key={row._id} style={styles.row}><View style={styles.rowText}><Text style={styles.rowTitle}>{String(row.name ?? "Subject")}</Text><Text style={styles.rowMeta}>{[row.code, row.category].filter(Boolean).join(" · ")}</Text></View><Pressable onPress={() => void deleteSubject(row)}><Text style={styles.remove}>Delete</Text></Pressable></View>)}
            </>
          )}
          {tab === "sessions" && (
            <>
              <View style={styles.panel}>
                <Text style={styles.sectionTitle}>Create academic session</Text>
                <Text style={styles.label}>Session name *</Text>
                <TextInput value={sessionName} onChangeText={setSessionName} style={styles.input} placeholder="e.g. 2026/2027" />
                <Text style={styles.label}>Start date (YYYY-MM-DD)</Text>
                <TextInput value={sessionStart} onChangeText={setSessionStart} style={styles.input} placeholder="2026-09-01" />
                <Text style={styles.label}>End date (YYYY-MM-DD)</Text>
                <TextInput value={sessionEnd} onChangeText={setSessionEnd} style={styles.input} placeholder="2027-07-31" />
                <Pressable disabled={saving} onPress={() => void createSession()} style={styles.submit}><Text style={styles.submitText}>{saving ? "Saving…" : "Create session"}</Text></Pressable>
              </View>
              <Text style={styles.sectionTitle}>Sessions</Text>
              {sessions.map((row) => <View key={row._id} style={styles.row}><View style={styles.rowText}><Text style={styles.rowTitle}>{String(row.name ?? "Session")}</Text><Text style={styles.rowMeta}>{row.isCurrent ? "Current session" : "Previous or upcoming"}</Text></View>{row.isCurrent ? <Text style={styles.current}>Current</Text> : <Pressable onPress={() => void makeSessionCurrent(row._id)}><Text style={styles.action}>Set current</Text></Pressable>}</View>)}
            </>
          )}
          {tab === "terms" && (
            <>
              <Text style={styles.label}>Select academic session</Text>
              <View style={styles.chips}>{sessions.map((row) => <Pressable key={row._id} onPress={() => setSelectedSession(row._id)}><Text style={[styles.chip, selectedSession === row._id && styles.chipActive]}>{String(row.name)}</Text></Pressable>)}</View>
              <View style={styles.panel}>
                <Text style={styles.sectionTitle}>Create term</Text>
                <Text style={styles.label}>Term name *</Text>
                <TextInput value={termName} onChangeText={setTermName} style={styles.input} placeholder="e.g. First Term" />
                <Text style={styles.label}>Start date (YYYY-MM-DD)</Text>
                <TextInput value={termStart} onChangeText={setTermStart} style={styles.input} placeholder="2026-09-01" />
                <Text style={styles.label}>End date (YYYY-MM-DD)</Text>
                <TextInput value={termEnd} onChangeText={setTermEnd} style={styles.input} placeholder="2026-12-18" />
                <Pressable disabled={saving || !selectedSession} onPress={() => void createTerm()} style={styles.submit}><Text style={styles.submitText}>{saving ? "Saving…" : "Create term"}</Text></Pressable>
              </View>
              <Text style={styles.sectionTitle}>Terms</Text>
              {terms.map((row) => <View key={row._id} style={styles.row}><View style={styles.rowText}><Text style={styles.rowTitle}>{String(row.name ?? "Term")}</Text><Text style={styles.rowMeta}>{row.isCurrent ? "Current term" : "Not current"}</Text></View>{row.isCurrent ? <Text style={styles.current}>Current</Text> : <Pressable onPress={() => void makeTermCurrent(row._id)}><Text style={styles.action}>Set current</Text></Pressable>}</View>)}
            </>
          )}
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
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 6 },
  chip: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, fontSize: 10, fontWeight: "800" },
  chipActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  submit: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 18 },
  submitText: { color: "#FFFFFF", fontWeight: "900", fontSize: 12 },
  row: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 11, padding: 13, marginTop: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rowText: { flex: 1, paddingRight: 10 },
  rowTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  rowMeta: { color: "#64748B", fontSize: 11, marginTop: 4 },
  action: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  current: { color: "#166534", fontSize: 11, fontWeight: "900" },
  remove: { color: "#B91C1C", fontSize: 11, fontWeight: "900" },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
