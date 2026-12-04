import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type Row = { _id: string; name: string; isCurrent?: boolean; sessionId?: string };
type Trait = { key: string; name: string };
type Student = { _id: string; firstName: string; middleName?: string; lastName: string; admissionNumber: string };
type Assessment = { psychomotor?: Array<{ traitKey: string; rating: number }>; affective?: Array<{ traitKey: string; rating: number }>; teacherComment?: string };
type StudentRow = { student: Student; assessment: Assessment | null };
type Ratings = { psychomotor: Record<string, number>; affective: Record<string, number>; comment: string };

const psychomotorTraits: Trait[] = [
  { key: "handwriting", name: "Handwriting" },
  { key: "creativity", name: "Drawing and creativity" },
  { key: "coordination", name: "Hand-eye coordination" },
  { key: "practicalSkills", name: "Practical skills" },
  { key: "sports", name: "Sports and physical activities" },
];
const affectiveTraits: Trait[] = [
  { key: "punctuality", name: "Punctuality" },
  { key: "honesty", name: "Honesty" },
  { key: "cooperation", name: "Cooperation" },
  { key: "respect", name: "Respect for others" },
  { key: "responsibility", name: "Responsibility" },
  { key: "selfControl", name: "Self-control" },
  { key: "initiative", name: "Initiative" },
];
const ratingLabels: Record<number, string> = { 1: "Needs improvement", 2: "Fair", 3: "Good", 4: "Very good", 5: "Excellent" };

function defaultRatings(row: StudentRow): Ratings {
  const psychomotor = Object.fromEntries(psychomotorTraits.map((trait) => [trait.key, 3]));
  const affective = Object.fromEntries(affectiveTraits.map((trait) => [trait.key, 3]));
  for (const item of row.assessment?.psychomotor ?? []) psychomotor[item.traitKey] = item.rating;
  for (const item of row.assessment?.affective ?? []) affective[item.traitKey] = item.rating;
  return { psychomotor, affective, comment: row.assessment?.teacherComment ?? "" };
}

export function TraitAssessmentScreen() {
  const [classes, setClasses] = useState<Row[]>([]);
  const [sessions, setSessions] = useState<Row[]>([]);
  const [terms, setTerms] = useState<Row[]>([]);
  const [classId, setClassId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [termId, setTermId] = useState("");
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [ratings, setRatings] = useState<Record<string, Ratings>>({});
  const [savingId, setSavingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingStudents, setLoadingStudents] = useState(false);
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
      const [classRows, sessionRows, termRows] = await Promise.all([
        apiRequest<Row[]>("/classes", { token }),
        apiRequest<Row[]>("/sessions", { token }),
        apiRequest<Row[]>("/terms", { token }),
      ]);
      setClasses(classRows); setSessions(sessionRows); setTerms(termRows);
      const session = sessionRows.find((row) => row.isCurrent) ?? sessionRows[0];
      const term = termRows.find((row) => row.isCurrent && (!row.sessionId || row.sessionId === session?._id))
        ?? termRows.find((row) => !row.sessionId || row.sessionId === session?._id);
      if (session?._id) setSessionId(session._id);
      if (term?._id) setTermId(term._id);
      if (classRows[0]?._id) setClassId(classRows[0]._id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load trait assessment setup."); }
    finally { setLoading(false); }
  }, [getToken]);

  const loadStudents = useCallback(async () => {
    if (!classId || !sessionId || !termId) { setStudents([]); return; }
    setLoadingStudents(true); setError(""); setMessage("");
    try {
      const token = await getToken();
      const rows = await apiRequest<StudentRow[]>(
        `/trait-assessments/class/${encodeURIComponent(classId)}?sessionId=${encodeURIComponent(sessionId)}&termId=${encodeURIComponent(termId)}`,
        { token },
      );
      setStudents(rows);
      setRatings(Object.fromEntries(rows.map((row) => [row.student._id, defaultRatings(row)])));
    } catch (cause) {
      setStudents([]);
      setError(cause instanceof Error ? cause.message : "Unable to load trait assessments. Only the assigned class teacher can assess this class.");
    } finally { setLoadingStudents(false); }
  }, [classId, sessionId, termId, getToken]);

  useEffect(() => { void loadSetup(); }, [loadSetup]);
  useEffect(() => { if (!loading) void loadStudents(); }, [loading, loadStudents]);

  const visibleTerms = useMemo(() => terms.filter((item) => !item.sessionId || item.sessionId === sessionId), [terms, sessionId]);

  function setRating(studentId: string, group: "psychomotor" | "affective", key: string, rating: number) {
    setRatings((current) => ({
      ...current,
      [studentId]: {
        ...(current[studentId] ?? { psychomotor: {}, affective: {}, comment: "" }),
        [group]: { ...(current[studentId]?.[group] ?? {}), [key]: rating },
      },
    }));
  }

  async function saveStudent(studentId: string) {
    const value = ratings[studentId];
    if (!value) return;
    setSavingId(studentId); setError(""); setMessage("");
    try {
      const token = await getToken();
      await apiRequest(`/trait-assessments/student/${encodeURIComponent(studentId)}`, {
        method: "PUT", token,
        body: {
          classId, sessionId, termId,
          psychomotor: psychomotorTraits.map((trait) => ({ traitKey: trait.key, rating: value.psychomotor[trait.key] ?? 3 })),
          affective: affectiveTraits.map((trait) => ({ traitKey: trait.key, rating: value.affective[trait.key] ?? 3 })),
          teacherComment: value.comment,
        },
      });
      setMessage("Trait assessment saved.");
      await loadStudents();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save trait assessment."); }
    finally { setSavingId(""); }
  }

  function renderTraitGroup(studentId: string, group: "psychomotor" | "affective", traits: Trait[]) {
    return traits.map((trait) => {
      const selected = ratings[studentId]?.[group]?.[trait.key] ?? 3;
      return (
        <View key={trait.key} style={styles.traitRow}>
          <Text style={styles.traitName}>{trait.name}</Text>
          <View style={styles.ratingChoices}>
            {[1, 2, 3, 4, 5].map((rating) => <Pressable key={rating} onPress={() => setRating(studentId, group, trait.key, rating)}><Text style={[styles.rating, selected === rating && styles.ratingActive]}>{rating}</Text></Pressable>)}
          </View>
          <Text style={styles.ratingLabel}>{ratingLabels[selected]}</Text>
        </View>
      );
    });
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Trait assessment</Text>
      <Text style={styles.subtitle}>Rate psychomotor and affective development for each student. The server checks class-teacher authorization and school academic context.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : (
        <>
          <Text style={styles.label}>Class</Text>
          <View style={styles.chips}>{classes.map((item) => <Pressable key={item._id} onPress={setClassId.bind(null, item._id)}><Text style={[styles.chip, classId === item._id && styles.chipActive]}>{item.name}</Text></Pressable>)}</View>
          <Text style={styles.label}>Academic session</Text>
          <View style={styles.chips}>{sessions.map((item) => <Pressable key={item._id} onPress={() => setSessionId(item._id)}><Text style={[styles.chip, sessionId === item._id && styles.chipActive]}>{item.name}</Text></Pressable>)}</View>
          <Text style={styles.label}>Term</Text>
          <View style={styles.chips}>{visibleTerms.map((item) => <Pressable key={item._id} onPress={() => setTermId(item._id)}><Text style={[styles.chip, termId === item._id && styles.chipActive]}>{item.name}</Text></Pressable>)}</View>
          <Text style={styles.sectionTitle}>Students ({students.length})</Text>
          {loadingStudents ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 25 }} /> : students.map((row) => {
            const studentId = row.student._id;
            return (
              <View key={studentId} style={styles.studentCard}>
                <Text style={styles.studentName}>{[row.student.firstName, row.student.middleName, row.student.lastName].filter(Boolean).join(" ")}</Text>
                <Text style={styles.meta}>{row.student.admissionNumber} · {row.assessment ? "Assessment saved" : "Not yet assessed"}</Text>
                <Text style={styles.groupTitle}>Psychomotor</Text>
                {renderTraitGroup(studentId, "psychomotor", psychomotorTraits)}
                <Text style={styles.groupTitle}>Affective</Text>
                {renderTraitGroup(studentId, "affective", affectiveTraits)}
                <Text style={styles.label}>Teacher comment</Text>
                <TextInput value={ratings[studentId]?.comment ?? ""} onChangeText={(value) => setRatings((current) => ({ ...current, [studentId]: { ...current[studentId], comment: value } }))} style={styles.comment} multiline placeholder="Optional comment about the student's development" />
                <Pressable disabled={savingId === studentId} onPress={() => void saveStudent(studentId)} style={styles.saveButton}>
                  {savingId === studentId ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>Save assessment</Text>}
                </Pressable>
              </View>
            );
          })}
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
  label: { color: "#334155", fontSize: 11, fontWeight: "800", marginTop: 15, marginBottom: 7 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: { color: "#475569", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, fontSize: 10, fontWeight: "800" },
  chipActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  sectionTitle: { color: "#1E293B", fontSize: 17, fontWeight: "900", marginTop: 22, marginBottom: 10 },
  studentCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 14, marginTop: 10 },
  studentName: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  meta: { color: "#64748B", fontSize: 10, marginTop: 4 },
  groupTitle: { color: "#0B6E99", fontSize: 12, fontWeight: "900", marginTop: 18, marginBottom: 7 },
  traitRow: { borderTopWidth: 1, borderTopColor: "#EEF2F6", paddingVertical: 10 },
  traitName: { color: "#334155", fontSize: 11, fontWeight: "700" },
  ratingChoices: { flexDirection: "row", gap: 7, marginTop: 7 },
  rating: { width: 31, height: 31, textAlign: "center", textAlignVertical: "center", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 16, overflow: "hidden", color: "#64748B", fontSize: 11, fontWeight: "900", paddingTop: 7 },
  ratingActive: { color: "#FFFFFF", backgroundColor: "#0B6E99", borderColor: "#0B6E99" },
  ratingLabel: { color: "#829AB1", fontSize: 9, marginTop: 5 },
  comment: { minHeight: 65, textAlignVertical: "top", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 10, color: "#1E293B", fontSize: 11 },
  saveButton: { backgroundColor: "#0B6E99", borderRadius: 9, padding: 13, alignItems: "center", marginTop: 15 },
  saveText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
