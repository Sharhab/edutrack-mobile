import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

type AcademicItem = { _id: string; name: string; isCurrent?: boolean; sessionId?: string };
type ClassItem = { _id: string; name: string; level?: string };
type SubjectItem = { _id: string; name: string; code?: string; classIds?: string[] };
type StudentItem = {
  _id: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  fullName?: string;
  admissionNumber?: string;
};
type SchemeComponent = { key: string; label: string; maxScore: number; enabled?: boolean; order?: number };
type ResultScheme = { name: string; totalMax: number; components: SchemeComponent[] };
type ResultContext = {
  classes: ClassItem[];
  subjects: SubjectItem[];
  sessions: AcademicItem[];
  terms: AcademicItem[];
  session?: AcademicItem | null;
  term?: AcademicItem | null;
};
type ExistingResult = {
  studentId: string | { _id: string };
  scores?: Record<string, number | null>;
  ca1?: number | null;
  ca2?: number | null;
  assignment?: number | null;
  exam?: number | null;
  status?: string;
};
type ResultRow = {
  student: StudentItem;
  scores: Record<string, string>;
  status: string;
};

function idOf(value: string | { _id?: string } | undefined) {
  return typeof value === "string" ? value : value?._id ?? "";
}

function studentName(student: StudentItem) {
  return student.fullName?.trim() || [student.firstName, student.middleName, student.lastName]
    .filter((part) => String(part ?? "").trim())
    .join(" ") || "Unnamed student";
}

function scoreSnapshot(rows: ResultRow[]) {
  return JSON.stringify(rows.map((row) => ({ studentId: row.student._id, scores: row.scores })));
}

export function TeacherResultsEntryScreen() {
  const { user } = useAuth();
  const [context, setContext] = useState<ResultContext | null>(null);
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [termId, setTermId] = useState("");
  const [rows, setRows] = useState<ResultRow[]>([]);
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [search, setSearch] = useState("");
  const [scheme, setScheme] = useState<ResultScheme | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingClass, setLoadingClass] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const classRequestId = useRef(0);

  useEffect(() => {
    classRequestId.current += 1;
  }, [classId, subjectId, sessionId, termId]);

  useEffect(() => () => {
    classRequestId.current += 1;
  }, []);

  const subjects = useMemo(() => (context?.subjects ?? []).filter((subject) =>
    (subject.classIds ?? []).some((id) => idOf(id) === classId)
  ), [context?.subjects, classId]);
  const components = useMemo(() => (scheme?.components ?? []).filter((item) => item.enabled !== false), [scheme]);
  const locked = rows.some((row) => row.status === "published" || row.status === "locked");
  const changed = scoreSnapshot(rows) !== savedSnapshot;
  const visibleRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter(({ student }) =>
      studentName(student).toLowerCase().includes(query) ||
      (student.admissionNumber ?? "").toLowerCase().includes(query)
    );
  }, [rows, search]);

  const loadContext = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<ResultContext>("/results/teacher/results/context", { token });
      setContext(result);
      const session = result.session ?? result.sessions?.find((item) => item.isCurrent) ?? result.sessions?.[0];
      const term = result.term ?? result.terms?.find((item) => !session || item.sessionId === session._id)
        ?? result.terms?.find((item) => item.isCurrent) ?? result.terms?.[0];
      const initialClass = result.classes?.[0]?._id ?? "";
      setClassId(initialClass);
      setSessionId(session?._id ?? "");
      setTermId(term?._id ?? "");
      const initialSubject = (result.subjects ?? []).find((item) =>
        (item.classIds ?? []).some((id) => idOf(id) === initialClass)
      );
      setSubjectId(initialSubject?._id ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load teacher result context.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void loadContext(); }, [loadContext]);

  useEffect(() => {
    if (!classId) { setSubjectId(""); return; }
    if (!subjects.some((item) => item._id === subjectId)) setSubjectId(subjects[0]?._id ?? "");
  }, [classId, subjects, subjectId]);

  const loadClassData = useCallback(async () => {
    if (!classId || !subjectId || !sessionId || !termId) {
      setRows([]);
      setSavedSnapshot("");
      setScheme(null);
      return;
    }
    const requestId = ++classRequestId.current;
    setLoadingClass(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [roster, schemeResult, existing] = await Promise.all([
        apiRequest<{ students: StudentItem[] }>(
          `/teacher/classes/${encodeURIComponent(classId)}/students?sessionId=${encodeURIComponent(sessionId)}`, { token }
        ),
        apiRequest<{ scheme: ResultScheme | null }>(
          `/result-scheme?classId=${encodeURIComponent(classId)}`, { token }
        ),
        apiRequest<ExistingResult[]>(
          `/results?classId=${encodeURIComponent(classId)}&subjectId=${encodeURIComponent(subjectId)}&sessionId=${encodeURIComponent(sessionId)}&termId=${encodeURIComponent(termId)}`, { token }
        ),
      ]);
      if (requestId !== classRequestId.current) return;
      const resultByStudent = new Map<string, ExistingResult>();
      (Array.isArray(existing) ? existing : []).forEach((item) => resultByStudent.set(idOf(item.studentId), item));
      const activeComponents = (schemeResult.scheme?.components ?? []).filter((item) => item.enabled !== false);
      const mapped = (roster.students ?? []).map((student): ResultRow => {
        const previous = resultByStudent.get(student._id);
        const previousScores = previous?.scores ?? {
          ca1: previous?.ca1 ?? null,
          ca2: previous?.ca2 ?? null,
          assignment: previous?.assignment ?? null,
          exam: previous?.exam ?? null,
        };
        return {
          student,
          status: previous?.status ?? "draft",
          scores: Object.fromEntries(activeComponents.map((component) => {
            const value = previousScores[component.key];
            return [component.key, value === null || value === undefined ? "" : String(value)];
          })),
        };
      });
      setScheme(schemeResult.scheme);
      setRows(mapped);
      setSavedSnapshot(scoreSnapshot(mapped));
      if (!schemeResult.scheme) setError("No assessment scheme is configured for this class. Ask your school administrator to configure one.");
    } catch (cause) {
      if (requestId === classRequestId.current) setError(cause instanceof Error ? cause.message : "Unable to load class students and saved results.");
    } finally {
      if (requestId === classRequestId.current) setLoadingClass(false);
    }
  }, [classId, subjectId, sessionId, termId]);

  useEffect(() => { void loadClassData(); }, [loadClassData]);

  function updateScore(studentId: string, component: SchemeComponent, rawValue: string) {
    if (locked) {
      setError("Published or locked results cannot be edited. Contact your school administrator.");
      return;
    }
    if (rawValue && !/^\\d*(\\.\\d*)?$/.test(rawValue)) return;
    if (rawValue && (!Number.isFinite(Number(rawValue)) || Number(rawValue) < 0 || Number(rawValue) > component.maxScore)) {
      setError(`${component.label} must be between 0 and ${component.maxScore}.`);
      return;
    }
    setError("");
    setMessage("");
    setRows((current) => current.map((row) => row.student._id === studentId
      ? { ...row, scores: { ...row.scores, [component.key]: rawValue } }
      : row
    ));
  }

  async function saveDraft() {
    if (!classId || !subjectId || !sessionId || !termId || !scheme) {
      setError("Select a class, subject, session and term, and confirm the assessment scheme is available.");
      return;
    }
    if (locked) {
      setError("Published or locked results cannot be edited. Contact your school administrator.");
      return;
    }
    const changedRows = rows.filter((row) => {
      const baseline = JSON.parse(savedSnapshot || "[]") as Array<{ studentId: string; scores: Record<string, string> }>;
      const previous = baseline.find((item) => item.studentId === row.student._id);
      return previous ? JSON.stringify(previous.scores) !== JSON.stringify(row.scores)
        : Object.values(row.scores).some((value) => value !== "");
    });
    if (!changedRows.length) { setMessage("There are no score changes to save."); return; }
    let results: Array<{ studentId: string; scores: Record<string, number | null> }>;
    try {
      results = changedRows.map((row) => {
        const scores: Record<string, number | null> = {};
        for (const component of components) {
          const raw = row.scores[component.key]?.trim() ?? "";
          const value = raw === "" ? null : Number(raw);
          if (value !== null && (!Number.isFinite(value) || value < 0 || value > component.maxScore)) {
            throw new Error(`${studentName(row.student)}: ${component.label} must be between 0 and ${component.maxScore}.`);
          }
          scores[component.key] = value;
        }
        return { studentId: row.student._id, scores };
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Check the entered scores.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest("/results/bulk-upsert", {
        method: "POST",
        token,
        body: { classId, subjectId, sessionId, termId, results },
      });
      setSavedSnapshot(scoreSnapshot(rows));
      setMessage(`Successfully saved ${results.length} student result(s) as draft.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save class results.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <View style={styles.center}><ActivityIndicator color="#0B6E99" size="large" /><Text style={styles.muted}>Loading academic context…</Text></View>;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Class result entry</Text>
      <Text style={styles.subtitle}>Enter scores for your assigned class. The school assessment scheme and backend grading rules remain authoritative.</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!message && <Text accessibilityRole="status" style={styles.success}>{message}</Text>}

      <Text style={styles.label}>Academic session</Text>
      <View style={styles.choices}>{(context?.sessions ?? []).map((item) => (
        <Pressable key={item._id} onPress={() => setSessionId(item._id)}><Text style={[styles.choice, sessionId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>
      ))}</View>
      <Text style={styles.label}>Term</Text>
      <View style={styles.choices}>{(context?.terms ?? []).filter((item) => !item.sessionId || item.sessionId === sessionId).map((item) => (
        <Pressable key={item._id} onPress={() => setTermId(item._id)}><Text style={[styles.choice, termId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>
      ))}</View>
      <Text style={styles.label}>Class</Text>
      <View style={styles.choices}>{(context?.classes ?? []).map((item) => (
        <Pressable key={item._id} onPress={() => setClassId(item._id)}><Text style={[styles.choice, classId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>
      ))}</View>
      <Text style={styles.label}>Subject</Text>
      <View style={styles.choices}>{subjects.map((item) => (
        <Pressable key={item._id} onPress={() => setSubjectId(item._id)}><Text style={[styles.choice, subjectId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>
      ))}</View>

      <Text style={styles.label}>Find student</Text>
      <TextInput value={search} onChangeText={setSearch} placeholder="Search name or admission number" style={styles.searchInput} />
      <View style={styles.summaryRow}>
        <Text style={styles.summaryText}>{rows.length} students</Text>
        <Text style={styles.summaryText}>{locked ? "Published / locked" : changed ? "Unsaved changes" : "All changes saved"}</Text>
      </View>

      {loadingClass ? <ActivityIndicator color="#0B6E99" style={{ marginVertical: 20 }} /> : !rows.length ? (
        <Text style={styles.empty}>No students found for this class and academic session.</Text>
      ) : visibleRows.map((row) => (
        <View key={row.student._id} style={styles.studentCard}>
          <View style={styles.studentHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.studentName}>{studentName(row.student)}</Text>
              <Text style={styles.studentMeta}>{row.student.admissionNumber || "No admission number"}</Text>
            </View>
            <Text style={styles.status}>{row.status}</Text>
          </View>
          {components.map((component) => (
            <View key={component.key} style={styles.scoreRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.componentLabel}>{component.label}</Text>
                <Text style={styles.componentMax}>Maximum {component.maxScore}</Text>
              </View>
              <TextInput
                value={row.scores[component.key] ?? ""}
                onChangeText={(value) => updateScore(row.student._id, component, value)}
                editable={!locked}
                keyboardType="decimal-pad"
                placeholder="—"
                style={styles.scoreInput}
              />
            </View>
          ))}
        </View>
      ))}

      <Pressable disabled={saving || loadingClass || !scheme || locked || !changed} onPress={() => void saveDraft()} style={[styles.submit, (saving || loadingClass || !scheme || locked || !changed) && styles.disabled]}>
        {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Save all changed results</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 18, paddingTop: 52, paddingBottom: 45 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB", gap: 12 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 18, marginBottom: 8 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9, fontSize: 11, fontWeight: "700" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  searchInput: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 10, padding: 12, color: "#1E293B" },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 14, marginBottom: 8 },
  summaryText: { color: "#64748B", fontSize: 11, fontWeight: "800" },
  studentCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 13, marginTop: 10 },
  studentHeader: { flexDirection: "row", alignItems: "center", marginBottom: 8 },
  studentName: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  studentMeta: { color: "#64748B", fontSize: 10, marginTop: 3 },
  status: { color: "#64748B", fontSize: 10, textTransform: "capitalize" },
  scoreRow: { flexDirection: "row", alignItems: "center", borderTopWidth: 1, borderTopColor: "#EDF2F6", paddingTop: 10, marginTop: 9 },
  componentLabel: { color: "#334155", fontSize: 12, fontWeight: "800" },
  componentMax: { color: "#94A3B8", fontSize: 10, marginTop: 3 },
  scoreInput: { width: 78, borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 9, color: "#1E293B", textAlign: "center", fontWeight: "800" },
  submit: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 20 },
  submitText: { color: "#FFFFFF", fontSize: 13, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  empty: { color: "#64748B", textAlign: "center", padding: 24, backgroundColor: "#FFFFFF", borderRadius: 12, marginTop: 15 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  muted: { color: "#64748B", fontSize: 13 },
});
