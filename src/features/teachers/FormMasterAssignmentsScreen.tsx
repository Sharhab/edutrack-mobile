import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";
import { useAuth } from "@/contexts/AuthContext";

type Option = { value: string; label: string; isCurrent?: boolean };
type Assignment = {
  _id: string;
  sessionId?: { _id?: string; name?: string } | string;
  classId?: { _id?: string; name?: string; level?: string } | string;
  teacherId?: { _id?: string; employeeId?: string; userId?: { firstName?: string; lastName?: string; email?: string } } | string;
  history?: Array<{ changedAt?: string; teacherId?: { employeeId?: string }; teacherUserId?: { firstName?: string; lastName?: string } }>;
};

function idOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "_id" in value) return String((value as { _id: unknown })._id);
  return "";
}
function teacherName(value: Assignment["teacherId"]) {
  if (!value || typeof value === "string") return "Teacher";
  return [value.userId?.firstName, value.userId?.lastName].filter(Boolean).join(" ") || value.employeeId || "Teacher";
}

export function FormMasterAssignmentsScreen() {
  const { user } = useAuth();
  const [classes, setClasses] = useState<Option[]>([]);
  const [teachers, setTeachers] = useState<Option[]>([]);
  const [sessions, setSessions] = useState<Option[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [classId, setClassId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [reassignIds, setReassignIds] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true); setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [classRows, teacherRows, sessionRows] = await Promise.all([
        apiRequest<Option[]>("/options/classes", { token }),
        apiRequest<Option[]>("/options/teachers", { token }),
        apiRequest<Option[]>("/options/sessions", { token }),
      ]);
      setClasses(classRows);
      setTeachers(teacherRows);
      setSessions(sessionRows);
      const current = sessionRows.find((item) => item.isCurrent) ?? sessionRows[0];
      const selectedSession = sessionId || current?.value || "";
      setSessionId(selectedSession);
      setClassId((value) => value || classRows[0]?.value || "");
      setTeacherId((value) => value || teacherRows[0]?.value || "");
      const rows = await apiRequest<Assignment[]>(`/form-master-assignments?sessionId=${encodeURIComponent(selectedSession)}`, { token });
      setAssignments(rows);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load Form Master assignments.");
    } finally {
      setLoading(false);
    }
  }, [user?.id, sessionId]);

  useEffect(() => { void load(); }, [load]);

  async function changeSession(value: string) {
    setSessionId(value);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      setAssignments(await apiRequest<Assignment[]>(`/form-master-assignments?sessionId=${encodeURIComponent(value)}`, { token }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load assignments for this session.");
    }
  }

  async function createAssignment() {
    if (!sessionId || !classId || !teacherId) { setError("Select a session, class and teacher."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest("/form-master-assignments", { method: "POST", token, body: { sessionId, classId, teacherId } });
      setMessage("Form Master assigned successfully.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to assign Form Master.");
    } finally { setSaving(false); }
  }

  async function reassign(assignmentId: string) {
    const nextTeacherId = reassignIds[assignmentId];
    if (!nextTeacherId) { setError("Choose the replacement teacher first."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(`/form-master-assignments/${encodeURIComponent(assignmentId)}/reassign`, {
        method: "PATCH", token, body: { teacherId: nextTeacherId },
      });
      setMessage("Form Master reassigned. The previous assignment has been preserved in the history.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to reassign Form Master.");
    } finally { setSaving(false); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Form Master assignments</Text>
      <Text style={styles.subtitle}>Assign one Form Master to each class for an academic session. Reassignments are retained in the assignment history.</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Academic session</Text>
        <View style={styles.choices}>{sessions.map((item) => <Pressable key={item.value} onPress={() => void changeSession(item.value)} style={[styles.chip, sessionId === item.value && styles.activeChip]}><Text style={[styles.chipText, sessionId === item.value && styles.activeText]}>{item.label}</Text></Pressable>)}</View>
        <Text style={styles.sectionTitle}>Assign a Form Master</Text>
        <Text style={styles.label}>Class</Text>
        <View style={styles.choices}>{classes.map((item) => <Pressable key={item.value} onPress={() => setClassId(item.value)} style={[styles.chip, classId === item.value && styles.activeChip]}><Text style={[styles.chipText, classId === item.value && styles.activeText]}>{item.label}</Text></Pressable>)}</View>
        <Text style={styles.label}>Teacher</Text>
        <View style={styles.choices}>{teachers.map((item) => <Pressable key={item.value} onPress={() => setTeacherId(item.value)} style={[styles.chip, teacherId === item.value && styles.activeChip]}><Text style={[styles.chipText, teacherId === item.value && styles.activeText]}>{item.label}</Text></Pressable>)}</View>
        <Pressable disabled={saving} onPress={() => void createAssignment()} style={[styles.primary, saving && styles.disabled]}><Text style={styles.primaryText}>{saving ? "Saving…" : "Assign Form Master"}</Text></Pressable>
      </View>
      <Text style={styles.sectionTitle}>Current assignments</Text>
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 24 }} /> : assignments.map((item) => {
        const classLabel = typeof item.classId === "object" && item.classId ? [item.classId.name, item.classId.level].filter(Boolean).join(" ") : "Class";
        const assignmentId = item._id;
        return (
          <View key={assignmentId} style={styles.assignment}>
            <Text style={styles.className}>{classLabel}</Text>
            <Text style={styles.teacherName}>{teacherName(item.teacherId)}</Text>
            <Text style={styles.meta}>{typeof item.sessionId === "object" ? item.sessionId?.name : "Selected session"}</Text>
            <Text style={styles.label}>Reassign to</Text>
            <View style={styles.choices}>{teachers.filter((teacher) => teacher.value !== idOf(item.teacherId)).map((teacher) => <Pressable key={teacher.value} onPress={() => setReassignIds((current) => ({ ...current, [assignmentId]: teacher.value }))} style={[styles.chip, reassignIds[assignmentId] === teacher.value && styles.activeChip]}><Text style={[styles.chipText, reassignIds[assignmentId] === teacher.value && styles.activeText]}>{teacher.label}</Text></Pressable>)}</View>
            <Pressable disabled={saving || !reassignIds[assignmentId]} onPress={() => void reassign(assignmentId)} style={styles.secondary}><Text style={styles.secondaryText}>Save reassignment</Text></Pressable>
            {!!item.history?.length && <Text style={styles.meta}>Previous assignments recorded: {item.history.length}</Text>}
          </View>
        );
      })}
      {!loading && !assignments.length && <View style={styles.empty}><Text style={styles.className}>No Form Masters assigned</Text><Text style={styles.meta}>Create the first assignment for this academic session.</Text></View>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 18, paddingTop: 52, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 26, fontWeight: "900", marginTop: 18 },
  subtitle: { color: "#64748B", fontSize: 12, lineHeight: 19, marginTop: 6 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 14, marginTop: 18 },
  sectionTitle: { color: "#1E293B", fontSize: 14, fontWeight: "900", marginTop: 17, marginBottom: 9 },
  label: { color: "#475569", fontSize: 11, fontWeight: "800", marginTop: 13, marginBottom: 7 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: { borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#FFFFFF" },
  activeChip: { borderColor: "#0B6E99", backgroundColor: "#DFF2FA" },
  chipText: { color: "#475569", fontSize: 10, fontWeight: "700" },
  activeText: { color: "#075985" },
  primary: { backgroundColor: "#0B6E99", borderRadius: 9, padding: 13, alignItems: "center", marginTop: 16 },
  primaryText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  assignment: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 10 },
  className: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  teacherName: { color: "#0B6E99", fontSize: 12, fontWeight: "800", marginTop: 5 },
  meta: { color: "#64748B", fontSize: 10, marginTop: 5 },
  secondary: { alignSelf: "flex-start", borderWidth: 1, borderColor: "#0B6E99", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginTop: 12 },
  secondaryText: { color: "#0B6E99", fontSize: 10, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 16, marginTop: 14 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
