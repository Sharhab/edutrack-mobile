import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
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

type AcademicItem = { _id: string; name: string; startDate?: string; endDate?: string; isCurrent?: boolean; sessionId?: string | { _id: string }; order?: number };

function getSessionId(value: AcademicItem["sessionId"]): string {
  return typeof value === "string" ? value : value?._id || "";
}

export function AcademicPeriodManagementScreen() {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<AcademicItem[]>([]);
  const [terms, setTerms] = useState<AcademicItem[]>([]);
  const [sessionName, setSessionName] = useState("");
  const [sessionStart, setSessionStart] = useState("");
  const [sessionEnd, setSessionEnd] = useState("");
  const [sessionCurrent, setSessionCurrent] = useState(false);
  const [termName, setTermName] = useState("");
  const [termStart, setTermStart] = useState("");
  const [termEnd, setTermEnd] = useState("");
  const [termCurrent, setTermCurrent] = useState(false);
  const [termOrder, setTermOrder] = useState("1");
  const [selectedSession, setSelectedSession] = useState("");
  const [selectedTermId, setSelectedTermId] = useState("");
  const [editTermStart, setEditTermStart] = useState("");
  const [editTermEnd, setEditTermEnd] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [sessionRows, termRows] = await Promise.all([
        apiRequest<AcademicItem[]>("/sessions", { token }),
        apiRequest<AcademicItem[]>("/terms", { token }),
      ]);
      setSessions(sessionRows);
      setTerms(termRows);
      const current = sessionRows.find((item) => item.isCurrent) ?? sessionRows[0];
      setSelectedSession((existing) => existing || current?._id || "");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load academic periods.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  async function createSession() {
    if (sessionName.trim().length < 3) {
      setError("Session name must contain at least three characters.");
      return;
    }
    if (!sessionStart || !sessionEnd) {
      setError("Enter both the session start and end dates.");
      return;
    }
    if (sessionEnd < sessionStart) {
      setError("Session end date must be on or after its start date.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest("/sessions", {
        method: "POST",
        token,
        body: {
          name: sessionName.trim(),
          startDate: sessionStart || null,
          endDate: sessionEnd || null,
          isCurrent: sessionCurrent,
        },
      });
      setSessionName("");
      setSessionStart("");
      setSessionEnd("");
      setSessionCurrent(false);
      setMessage("Academic session created.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to create session.");
    } finally {
      setSaving(false);
    }
  }

  async function createTerm() {
    const order = Number(termOrder);
    if (!selectedSession || termName.trim().length < 2 || !Number.isInteger(order) || order < 1) {
      setError("Select a session and enter a valid term name and order.");
      return;
    }
    if (!termStart || !termEnd) {
      setError("Enter both the term start and end dates.");
      return;
    }
    if (termEnd < termStart) {
      setError("Term end date must be on or after its start date.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest("/terms", {
        method: "POST",
        token,
        body: {
          sessionId: selectedSession,
          name: termName.trim(),
          startDate: termStart || null,
          endDate: termEnd || null,
          order,
          isCurrent: termCurrent,
        },
      });
      setTermName("");
      setTermStart("");
      setTermEnd("");
      setTermCurrent(false);
      setTermOrder(String(order + 1));
      setMessage("Academic term created.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to create term.");
    } finally {
      setSaving(false);
    }
  }

  async function setCurrent(path: "sessions" | "terms", id: string) {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(`/${path}/${encodeURIComponent(id)}/set-current`, { method: "PATCH", token });
      setMessage(path === "sessions" ? "Current academic session updated." : "Current term updated.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update current academic period.");
    } finally {
      setSaving(false);
    }
  }

  const visibleTerms = useMemo(
    () => terms.filter((term) => getSessionId(term.sessionId) === selectedSession),
    [selectedSession, terms],
  );
  const selectedTerm = visibleTerms.find((term) => term._id === selectedTermId);

  useEffect(() => {
    const current = visibleTerms.find((term) => term.isCurrent) ?? visibleTerms[0];
    setSelectedTermId((existing) => visibleTerms.some((term) => term._id === existing) ? existing : current?._id || "");
  }, [visibleTerms]);

  useEffect(() => {
    setEditTermStart(selectedTerm?.startDate ? String(selectedTerm.startDate).slice(0, 10) : "");
    setEditTermEnd(selectedTerm?.endDate ? String(selectedTerm.endDate).slice(0, 10) : "");
  }, [selectedTermId, selectedTerm?.startDate, selectedTerm?.endDate]);

  async function saveTermDates() {
    if (!selectedTermId) return;
    if (editTermStart && editTermEnd && editTermStart > editTermEnd) {
      setError("The term closing date cannot be before its start date.");
      return;
    }
    setSaving(true); setError(""); setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const updated = await apiRequest<AcademicItem>(`/terms/${encodeURIComponent(selectedTermId)}`, {
        method: "PATCH", token,
        body: { startDate: editTermStart || null, endDate: editTermEnd || null },
      });
      setTerms((current) => current.map((term) => term._id === selectedTermId ? { ...term, startDate: updated.startDate, endDate: updated.endDate } : term));
      setMessage("Academic calendar dates saved successfully.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save academic calendar dates.");
    } finally { setSaving(false); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Academic periods</Text>
      <Text style={styles.subtitle}>Create sessions and terms, set their dates and choose the active academic period for your school.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 24 }} /> : (
        <>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Academic sessions ({sessions.length})</Text>
            {sessions.map((item) => (
              <View key={item._id} style={styles.period}>
                <View style={styles.periodInfo}>
                  <Text style={styles.periodName}>{item.name} {item.isCurrent ? "· CURRENT" : ""}</Text>
                  <Text style={styles.meta}>{item.startDate ? new Date(item.startDate).toLocaleDateString() : "Start date not set"} — {item.endDate ? new Date(item.endDate).toLocaleDateString() : "End date not set"}</Text>
                </View>
                {!item.isCurrent && <Pressable disabled={saving} onPress={() => void setCurrent("sessions", item._id)} style={styles.action}><Text style={styles.actionText}>Set current</Text></Pressable>}
              </View>
            ))}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Create academic session</Text>
            <Text style={styles.label}>Session name</Text>
            <TextInput value={sessionName} onChangeText={setSessionName} style={styles.input} placeholder="e.g. 2026/2027" />
            <Text style={styles.label}>Start date (YYYY-MM-DD)</Text>
            <TextInput value={sessionStart} onChangeText={setSessionStart} style={styles.input} placeholder="2026-09-01" />
            <Text style={styles.label}>End date (YYYY-MM-DD)</Text>
            <TextInput value={sessionEnd} onChangeText={setSessionEnd} style={styles.input} placeholder="2027-07-31" />
            <Pressable onPress={() => setSessionCurrent((value) => !value)} style={styles.toggleRow}><Text style={styles.toggleMark}>{sessionCurrent ? "✓" : " "}</Text><Text style={styles.toggleText}>Make this the current session</Text></Pressable>
            <Pressable disabled={saving} onPress={() => void createSession()} style={[styles.primary, saving && styles.disabled]}><Text style={styles.primaryText}>Create session</Text></Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Academic terms</Text>
            <Text style={styles.label}>Select session</Text>
            <View style={styles.choices}>{sessions.map((item) => <Pressable key={item._id} onPress={() => setSelectedSession(item._id)}><Text style={[styles.choice, selectedSession === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>)}</View>
            {visibleTerms.map((item) => (
              <View key={item._id} style={styles.period}>
                <View style={styles.periodInfo}>
                  <Text style={styles.periodName}>{item.name} {item.isCurrent ? "· CURRENT" : ""}</Text>
                  <Text style={styles.meta}>Order {item.order ?? "—"} · {item.startDate ? new Date(item.startDate).toLocaleDateString() : "No start date"} — {item.endDate ? new Date(item.endDate).toLocaleDateString() : "No end date"}</Text>
                </View>
                <View style={styles.termActions}>
                  <Pressable onPress={() => setSelectedTermId(item._id)} style={styles.action}><Text style={styles.actionText}>Edit dates</Text></Pressable>
                  {!item.isCurrent && <Pressable disabled={saving} onPress={() => void setCurrent("terms", item._id)} style={styles.action}><Text style={styles.actionText}>Set current</Text></Pressable>}
                </View>
              </View>
            ))}
          </View>


          {selectedTerm && (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Edit academic calendar dates · {selectedTerm.name}</Text>
              <Text style={styles.label}>Term start date (YYYY-MM-DD)</Text>
              <TextInput value={editTermStart} onChangeText={setEditTermStart} style={styles.input} placeholder="2026-09-01" />
              <Text style={styles.label}>Term closing date (YYYY-MM-DD)</Text>
              <TextInput value={editTermEnd} onChangeText={setEditTermEnd} style={styles.input} placeholder="2026-12-18" />
              <Pressable disabled={saving} onPress={() => void saveTermDates()} style={[styles.primary, saving && styles.disabled]}><Text style={styles.primaryText}>{saving ? "Saving dates…" : "Save academic dates"}</Text></Pressable>
            </View>
          )}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Create term</Text>
            <Text style={styles.label}>Term name</Text>
            <TextInput value={termName} onChangeText={setTermName} style={styles.input} placeholder="e.g. First Term" />
            <Text style={styles.label}>Term order</Text>
            <TextInput value={termOrder} onChangeText={setTermOrder} keyboardType="number-pad" style={styles.input} />
            <Text style={styles.label}>Start date (YYYY-MM-DD)</Text>
            <TextInput value={termStart} onChangeText={setTermStart} style={styles.input} placeholder="2026-09-01" />
            <Text style={styles.label}>End date (YYYY-MM-DD)</Text>
            <TextInput value={termEnd} onChangeText={setTermEnd} style={styles.input} placeholder="2026-12-18" />
            <Pressable onPress={() => setTermCurrent((value) => !value)} style={styles.toggleRow}><Text style={styles.toggleMark}>{termCurrent ? "✓" : " "}</Text><Text style={styles.toggleText}>Make this the current term</Text></Pressable>
            <Pressable disabled={saving || !selectedSession} onPress={() => void createTerm()} style={[styles.primary, (saving || !selectedSession) && styles.disabled]}><Text style={styles.primaryText}>Create term</Text></Pressable>
          </View>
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
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 15, marginTop: 16 },
  sectionTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900" },
  period: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: "#EDF2F6", paddingTop: 11, marginTop: 11 },
  periodInfo: { flex: 1 },
  termActions: { flexDirection: "row", gap: 6, marginLeft: 8 },
  periodName: { color: "#1E293B", fontSize: 12, fontWeight: "900" },
  meta: { color: "#64748B", fontSize: 10, marginTop: 5 },
  action: { backgroundColor: "#E4F4FA", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, marginLeft: 8 },
  actionText: { color: "#075985", fontSize: 9, fontWeight: "900" },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 9, marginTop: 14 },
  toggleMark: { width: 20, height: 20, textAlign: "center", textAlignVertical: "center", borderWidth: 1, borderColor: "#0B6E99", borderRadius: 5, color: "#0B6E99", fontWeight: "900" },
  toggleText: { color: "#475569", fontSize: 12, fontWeight: "700" },
  label: { color: "#475569", fontSize: 11, fontWeight: "800", marginTop: 12, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 12 },
  primary: { backgroundColor: "#0B6E99", borderRadius: 9, padding: 13, alignItems: "center", marginTop: 14 },
  primaryText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  choice: { color: "#475569", backgroundColor: "#F1F5F9", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7, fontSize: 10, fontWeight: "800" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA" },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
