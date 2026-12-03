import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type Row = { _id: string; name: string; isCurrent?: boolean; status?: string; isActive?: boolean; firstName?: string; lastName?: string; employeeId?: string; userId?: { firstName?: string; lastName?: string; isActive?: boolean } };
type Assignment = {
  _id: string;
  sessionId: { _id: string; name: string } | string;
  classId: { _id: string; name: string; level?: string } | string;
  teacherId: { _id: string; employeeId?: string; userId?: { firstName?: string; lastName?: string; email?: string } } | string;
  history?: Array<{ teacherUserId?: { firstName?: string; lastName?: string }; changedAt?: string; changedBy?: { firstName?: string; lastName?: string } }>;
};

const idOf = (value: string | { _id: string }) => typeof value === "string" ? value : value._id;

export function FormMasterManagementScreen() {
  const [sessions, setSessions] = useState<Row[]>([]);
  const [classes, setClasses] = useState<Row[]>([]);
  const [teachers, setTeachers] = useState<Row[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [classId, setClassId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [reassignId, setReassignId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const getToken = useCallback(async () => {
    const token = await sessionStorage.getToken();
    if (!token) throw new Error("Please sign in again.");
    return token;
  }, []);

  const loadSetup = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const token = await getToken();
      const [sessionRows, classRows, teacherRows] = await Promise.all([
        apiRequest<Row[]>("/sessions", { token }),
        apiRequest<Row[]>("/classes", { token }),
        apiRequest<Row[]>("/teachers", { token }),
      ]);
      setSessions(sessionRows); setClasses(classRows);
      setTeachers(teacherRows.filter((teacher) => teacher.status === "active" && teacher.userId?.isActive !== false));
      const current = sessionRows.find((item) => item.isCurrent) ?? sessionRows[0];
      if (!sessionId && current?._id) setSessionId(current._id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load Form Master setup."); }
    finally { setLoading(false); }
  }, [getToken, sessionId]);

  const loadAssignments = useCallback(async () => {
    if (!sessionId) { setAssignments([]); return; }
    try {
      const token = await getToken();
      setAssignments(await apiRequest<Assignment[]>(`/form-master-assignments?sessionId=${encodeURIComponent(sessionId)}`, { token }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load Form Master assignments."); }
  }, [sessionId, getToken]);

  useEffect(() => { void loadSetup(); }, [loadSetup]);
  useEffect(() => { if (!loading) void loadAssignments(); }, [loading, loadAssignments]);

  const unassignedClasses = useMemo(() => classes.filter((item) => item.isActive !== false && !assignments.some((assignment) => idOf(assignment.classId) === item._id)), [classes, assignments]);

  async function saveAssignment() {
    if (!sessionId || !classId || !teacherId) { setError("Select an academic session, class and teacher."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const token = await getToken();
      await apiRequest("/form-master-assignments", {
        method: "POST", token, body: { sessionId, classId, teacherId },
      });
      setClassId(""); setTeacherId("");
      setMessage("Form Master assigned successfully.");
      await loadAssignments();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to assign Form Master."); }
    finally { setSaving(false); }
  }

  async function reassign() {
    if (!reassignId || !teacherId) { setError("Select the new Form Master teacher."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const token = await getToken();
      await apiRequest(`/form-master-assignments/${encodeURIComponent(reassignId)}/reassign`, {
        method: "PATCH", token, body: { teacherId },
      });
      setReassignId(""); setTeacherId("");
      setMessage("Form Master reassigned successfully. Previous assignment is preserved in history.");
      await loadAssignments();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to reassign Form Master."); }
    finally { setSaving(false); }
  }

  const className = (item: Assignment) => typeof item.classId === "object" ? item.classId.name : classes.find((row) => row._id === item.classId)?.name ?? "Class";
  const teacherName = (item: Assignment) => typeof item.teacherId === "object"
    ? [item.teacherId.userId?.firstName, item.teacherId.userId?.lastName].filter(Boolean).join(" ") || item.teacherId.employeeId || "Teacher"
    : teachers.find((row) => row._id === item.teacherId)?.name ?? "Teacher";

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack · School Admin</Text>
      <Text style={styles.title}>Form Master assignments</Text>
      <Text style={styles.subtitle}>Assign one Form Master to each class for an academic session. Reassignments retain the previous teacher in the server audit history.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : (
        <>
          <Text style={styles.label}>Academic session</Text>
          <View style={styles.choices}>{sessions.map((item) => <Pressable key={item._id} onPress={() => { setSessionId(item._id); setReassignId(""); }}><Text style={[styles.choice, sessionId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>)}</View>

          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>Assign a Form Master</Text>
            <Text style={styles.label}>Class</Text>
            <View style={styles.choices}>{unassignedClasses.map((item) => <Pressable key={item._id} onPress={() => setClassId(item._id)}><Text style={[styles.choice, classId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>)}</View>
            {!unassignedClasses.length && <Text style={styles.meta}>All active classes already have a Form Master for this session.</Text>}
            <Text style={styles.label}>Teacher</Text>
            <View style={styles.choices}>{teachers.map((item) => <Pressable key={item._id} onPress={() => { setTeacherId(item._id); setReassignId(""); }}><Text style={[styles.choice, teacherId === item._id && styles.choiceActive]}>{[item.userId?.firstName ?? item.firstName, item.userId?.lastName ?? item.lastName].filter(Boolean).join(" ") || item.employeeId || item.name}</Text></Pressable>)}</View>
            <Pressable disabled={saving || !unassignedClasses.length} onPress={() => void saveAssignment()} style={styles.submit}><Text style={styles.submitText}>{saving ? "Saving…" : "Assign Form Master"}</Text></Pressable>
          </View>

          <Text style={styles.sectionTitle}>Current assignments ({assignments.length})</Text>
          {assignments.map((item) => (
            <View key={item._id} style={styles.card}>
              <Text style={styles.className}>{className(item)}</Text>
              <Text style={styles.meta}>Form Master: {teacherName(item)}</Text>
              <Pressable onPress={() => { setReassignId(item._id); setTeacherId(""); }} style={styles.reassign}><Text style={styles.reassignText}>{reassignId === item._id ? "Choose replacement below" : "Reassign teacher"}</Text></Pressable>
              {reassignId === item._id && (
                <>
                  <View style={styles.choices}>{teachers.filter((teacher) => {
                    const currentTeacherId = typeof item.teacherId === "string" ? item.teacherId : item.teacherId._id;
                    return teacher._id !== currentTeacherId;
                  }).map((teacher) => <Pressable key={teacher._id} onPress={() => setTeacherId(teacher._id)}><Text style={[styles.choice, teacherId === teacher._id && styles.choiceActive]}>{[teacher.firstName, teacher.lastName].filter(Boolean).join(" ") || teacher.employeeId || teacher.name}</Text></Pressable>)}</View>
                  <Pressable disabled={saving || !teacherId} onPress={() => void reassign()} style={styles.submit}><Text style={styles.submitText}>{saving ? "Saving…" : "Confirm reassignment"}</Text></Pressable>
                </>
              )}
              {!!item.history?.length && (
                <View style={styles.historyBlock}>
                  <Text style={styles.historyTitle}>Assignment history</Text>
                  {item.history.map((entry, index) => (
                    <Text key={`${entry.changedAt ?? "history"}-${index}`} style={styles.history}>
                      {[entry.teacherUserId?.firstName, entry.teacherUserId?.lastName].filter(Boolean).join(" ") || "Previous teacher"}
                      {entry.changedAt ? ` · ${new Date(entry.changedAt).toLocaleDateString()}` : ""}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          ))}
          {!assignments.length && <Text style={styles.meta}>No Form Master assignments for this session yet.</Text>}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  label: { color: "#334155", fontSize: 11, fontWeight: "800", marginTop: 15, marginBottom: 7 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, fontSize: 10, fontWeight: "800" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  panel: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 15, marginTop: 18 },
  sectionTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900", marginTop: 20, marginBottom: 9 },
  submit: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 13, alignItems: "center", marginTop: 15 },
  submitText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 9 },
  className: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  meta: { color: "#64748B", fontSize: 10, marginTop: 6 },
  reassign: { alignSelf: "flex-start", paddingVertical: 8 },
  reassignText: { color: "#0B6E99", fontSize: 10, fontWeight: "900" },
  historyBlock: { borderTopWidth: 1, borderTopColor: "#E2E8F0", marginTop: 12, paddingTop: 9 },
  historyTitle: { color: "#64748B", fontSize: 10, fontWeight: "900", marginBottom: 5 },
  history: { color: "#829AB1", fontSize: 10, marginTop: 4 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
