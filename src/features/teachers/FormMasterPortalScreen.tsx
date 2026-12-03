import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";
import { useAuth } from "@/contexts/AuthContext";

type Option = { value: string; label: string; isCurrent?: boolean };
type FormMasterClass = { assignmentId: string; classId: string; name: string; level?: string; code?: string; studentCount: number; assignedAt?: string };
type Student = { _id: string; fullName: string; admissionNumber: string; gender?: string };

export function FormMasterPortalScreen() {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<Option[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [sessionName, setSessionName] = useState("");
  const [classes, setClasses] = useState<FormMasterClass[]>([]);
  const [selectedClass, setSelectedClass] = useState("");
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [error, setError] = useState("");

  const token = useCallback(async () => {
    const value = await sessionStorage.getToken();
    if (!value) throw new Error("Please sign in again.");
    return value;
  }, []);

  const loadOverview = useCallback(async (selectedSession?: string) => {
    if (!user?.id) return;
    setLoading(true); setError("");
    try {
      const accessToken = await token();
      const rows = await apiRequest<Option[]>("/options/sessions", { token: accessToken });
      setSessions(rows);
      const activeSession = selectedSession || sessionId || rows.find((item) => item.isCurrent)?.value || rows[0]?.value || "";
      setSessionId(activeSession);
      const result = await apiRequest<{
        teacher: { firstName: string; lastName: string; email?: string };
        session: { _id: string; name: string } | null;
        stats: { assignedClasses: number; totalStudents: number };
        classes: FormMasterClass[];
      }>(`/form-master-portal/overview${activeSession ? `?sessionId=${encodeURIComponent(activeSession)}` : ""}`, { token: accessToken });
      setSessionName(result.session?.name ?? "");
      setClasses(result.classes ?? []);
      if (!result.classes?.some((item) => item.classId === selectedClass)) {
        setSelectedClass("");
        setStudents([]);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load Form Master classes.");
    } finally { setLoading(false); }
  }, [user?.id, token, sessionId, selectedClass]);

  useEffect(() => { void loadOverview(); }, [loadOverview]);

  async function openClass(classId: string) {
    setSelectedClass(classId);
    setLoadingStudents(true);
    setError("");
    try {
      const accessToken = await token();
      const result = await apiRequest<{ students: Student[] }>(
        `/form-master-portal/classes/${encodeURIComponent(classId)}/students${sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : ""}`,
        { token: accessToken },
      );
      setStudents(result.students ?? []);
    } catch (cause) {
      setStudents([]);
      setError(cause instanceof Error ? cause.message : "Unable to load this class roster.");
    } finally { setLoadingStudents(false); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Form Master portal</Text>
      <Text style={styles.subtitle}>View the classes assigned to you as Form Master and access their student rosters.</Text>
      <Text style={styles.label}>Academic session</Text>
      <View style={styles.chips}>{sessions.map((item) => <Pressable key={item.value} onPress={() => { setSessionId(item.value); void loadOverview(item.value); }} style={[styles.chip, sessionId === item.value && styles.chipActive]}><Text style={[styles.chipText, sessionId === item.value && styles.chipTextActive]}>{item.label}</Text></Pressable>)}</View>
      {!!sessionName && <Text style={styles.session}>Showing assignments for {sessionName}</Text>}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" size="large" style={{ marginTop: 25 }} /> : (
        <>
          <View style={styles.stats}>
            <View style={styles.stat}><Text style={styles.statValue}>{classes.length}</Text><Text style={styles.statLabel}>Assigned classes</Text></View>
            <View style={styles.stat}><Text style={styles.statValue}>{classes.reduce((sum, item) => sum + item.studentCount, 0)}</Text><Text style={styles.statLabel}>Students</Text></View>
          </View>
          <Text style={styles.sectionTitle}>My assigned classes</Text>
          {classes.map((item) => (
            <Pressable key={item.assignmentId} onPress={() => void openClass(item.classId)} style={[styles.classCard, selectedClass === item.classId && styles.classSelected]}>
              <View style={styles.classTop}><Text style={styles.className}>{item.name} {item.level || ""}</Text><Text style={styles.count}>{item.studentCount} students</Text></View>
              {!!item.code && <Text style={styles.meta}>Class code: {item.code}</Text>}
              <Text style={styles.open}>{selectedClass === item.classId ? "Selected class" : "View student roster →"}</Text>
            </Pressable>
          ))}
          {!classes.length && <View style={styles.empty}><Text style={styles.className}>No Form Master assignments</Text><Text style={styles.meta}>Your school administrator has not assigned you as Form Master for this session.</Text></View>}
        </>
      )}
      {!!selectedClass && (
        <View style={styles.roster}>
          <Text style={styles.sectionTitle}>Student roster</Text>
          {loadingStudents ? <ActivityIndicator color="#0B6E99" /> : students.map((student) => (
            <View key={student._id} style={styles.studentRow}>
              <View style={{ flex: 1 }}><Text style={styles.studentName}>{student.fullName}</Text><Text style={styles.meta}>{student.admissionNumber}</Text></View>
              {!!student.gender && <Text style={styles.gender}>{student.gender}</Text>}
            </View>
          ))}
          {!loadingStudents && !students.length && <Text style={styles.meta}>No students are currently listed in this class.</Text>}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 18, paddingTop: 52, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 26, fontWeight: "900", marginTop: 18 },
  subtitle: { color: "#64748B", fontSize: 12, lineHeight: 19, marginTop: 6 },
  label: { color: "#475569", fontSize: 11, fontWeight: "800", marginTop: 18, marginBottom: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: { borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#FFFFFF" },
  chipActive: { borderColor: "#0B6E99", backgroundColor: "#DFF2FA" },
  chipText: { color: "#475569", fontSize: 10, fontWeight: "700" },
  chipTextActive: { color: "#075985" },
  session: { color: "#64748B", fontSize: 10, marginTop: 9 },
  stats: { flexDirection: "row", gap: 10, marginTop: 18 },
  stat: { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 12, borderWidth: 1, borderColor: "#E2EAF0", padding: 14 },
  statValue: { color: "#0B6E99", fontSize: 22, fontWeight: "900" },
  statLabel: { color: "#64748B", fontSize: 10, fontWeight: "700", marginTop: 4 },
  sectionTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900", marginTop: 22, marginBottom: 10 },
  classCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 8 },
  classSelected: { borderColor: "#0B6E99", backgroundColor: "#F0F9FC" },
  classTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  className: { color: "#1E293B", fontSize: 13, fontWeight: "900", flex: 1 },
  count: { color: "#0B6E99", fontSize: 10, fontWeight: "900" },
  meta: { color: "#64748B", fontSize: 10, marginTop: 5 },
  open: { color: "#0B6E99", fontSize: 10, fontWeight: "900", marginTop: 10 },
  roster: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 18 },
  studentRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 11, borderTopWidth: 1, borderTopColor: "#EDF2F6" },
  studentName: { color: "#1E293B", fontSize: 12, fontWeight: "800" },
  gender: { color: "#64748B", fontSize: 10, textTransform: "capitalize" },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 16, marginTop: 14 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
