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

type AcademicItem = { _id: string; name: string; isCurrent?: boolean; sessionId?: string };
type ClassItem = { _id: string; name: string; level?: string };
type SubjectItem = { _id: string; name: string; code?: string; classIds?: string[] };
type StudentItem = { _id: string; firstName: string; lastName: string; admissionNumber: string };
type SchemeComponent = { key: string; label: string; maxScore: number; aggregationMethod?: string };
type ResultScheme = { name: string; totalMax: number; components: SchemeComponent[] };
type ResultContext = {
  classes: ClassItem[];
  subjects: SubjectItem[];
  sessions: AcademicItem[];
  terms: AcademicItem[];
  session?: AcademicItem | null;
  term?: AcademicItem | null;
};
type SavedResult = { total?: number; grade?: string; remark?: string };

export function TeacherResultsEntryScreen() {
  const { user } = useAuth();
  const [context, setContext] = useState<ResultContext | null>(null);
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [termId, setTermId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [scheme, setScheme] = useState<ResultScheme | null>(null);
  const [scores, setScores] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadingClass, setLoadingClass] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [savedResult, setSavedResult] = useState<SavedResult | null>(null);

  const subjects = useMemo(() => (context?.subjects ?? []).filter((subject) =>
    !subject.classIds?.length || subject.classIds.some((id) => String(id) === classId)
  ), [context?.subjects, classId]);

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
      const term = result.term ?? result.terms?.find((item) =>
        !session || item.sessionId === session._id
      ) ?? result.terms?.find((item) => item.isCurrent) ?? result.terms?.[0];
      setClassId(result.classes?.[0]?._id ?? "");
      setSessionId(session?._id ?? "");
      setTermId(term?._id ?? "");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load teacher result context.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void loadContext(); }, [loadContext]);

  const loadClassData = useCallback(async () => {
    if (!classId || !sessionId) return;
    setLoadingClass(true);
    setError("");
    setStudents([]);
    setScheme(null);
    setStudentId("");
    setSubjectId("");
    setScores({});
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [roster, schemeResult] = await Promise.all([
        apiRequest<{ students: StudentItem[] }>(
          `/teacher/classes/${encodeURIComponent(classId)}/students?sessionId=${encodeURIComponent(sessionId)}`,
          { token },
        ),
        apiRequest<{ scheme: ResultScheme | null }>(
          `/result-scheme?classId=${encodeURIComponent(classId)}`,
          { token },
        ),
      ]);
      setStudents(roster.students ?? []);
      setStudentId(roster.students?.[0]?._id ?? "");
      setScheme(schemeResult.scheme);
      setScores(Object.fromEntries((schemeResult.scheme?.components ?? []).map((item) => [item.key, ""])));
      if (!schemeResult.scheme) setError("No assessment scheme is configured for this class. Ask your school administrator to configure one.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load class students and assessment scheme.");
    } finally {
      setLoadingClass(false);
    }
  }, [classId, sessionId]);

  useEffect(() => { void loadClassData(); }, [loadClassData]);

  function updateScore(key: string, value: string) {
    if (value && !/^\d*(\.\d*)?$/.test(value)) return;
    setScores((current) => ({ ...current, [key]: value }));
  }

  async function saveResult() {
    setError("");
    setMessage("");
    setSavedResult(null);
    if (!classId || !subjectId || !sessionId || !termId || !studentId || !scheme) {
      setError("Select a class, subject, academic period and student, and ensure a grading scheme is configured.");
      return;
    }

    const numericScores: Record<string, number> = {};
    for (const component of scheme.components) {
      const value = scores[component.key]?.trim() ? Number(scores[component.key]) : 0;
      if (!Number.isFinite(value) || value < 0 || value > component.maxScore) {
        setError(`${component.label} must be between 0 and ${component.maxScore}.`);
        return;
      }
      numericScores[component.key] = value;
    }

    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<SavedResult>("/results", {
        method: "POST",
        token,
        body: { studentId, classId, subjectId, sessionId, termId, scores: numericScores },
      });
      setSavedResult(result);
      setMessage("Student result saved as a draft.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save result.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color="#0B6E99" size="large" /><Text style={styles.muted}>Loading academic context…</Text></View>;
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Enter student result</Text>
      <Text style={styles.subtitle}>Scores are calculated using the school&apos;s configured assessment scheme and grading scale.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      <Text style={styles.label}>Academic session</Text>
      <View style={styles.choices}>
        {(context?.sessions ?? []).map((item) => (
          <Pressable key={item._id} onPress={() => { setSessionId(item._id); setStudentId(""); }}>
            <Text style={[styles.choice, sessionId === item._id && styles.choiceActive]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>Term</Text>
      <View style={styles.choices}>
        {(context?.terms ?? []).filter((item) => !item.sessionId || item.sessionId === sessionId).map((item) => (
          <Pressable key={item._id} onPress={() => setTermId(item._id)}>
            <Text style={[styles.choice, termId === item._id && styles.choiceActive]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>Class</Text>
      <View style={styles.choices}>
        {(context?.classes ?? []).map((item) => (
          <Pressable key={item._id} onPress={() => setClassId(item._id)}>
            <Text style={[styles.choice, classId === item._id && styles.choiceActive]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>Subject</Text>
      <View style={styles.choices}>
        {subjects.map((item) => (
          <Pressable key={item._id} onPress={() => setSubjectId(item._id)}>
            <Text style={[styles.choice, subjectId === item._id && styles.choiceActive]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>Student</Text>
      {loadingClass ? <ActivityIndicator color="#0B6E99" /> : (
        <View style={styles.choices}>
          {students.map((item) => (
            <Pressable key={item._id} onPress={() => { setStudentId(item._id); setSavedResult(null); setMessage(""); }}>
              <Text style={[styles.choice, studentId === item._id && styles.choiceActive]}>{item.firstName} {item.lastName}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {scheme && (
        <View style={styles.schemeCard}>
          <Text style={styles.schemeTitle}>{scheme.name}</Text>
          <Text style={styles.schemeSubtitle}>Maximum total: {scheme.totalMax}</Text>
          {scheme.components.map((component) => (
            <View key={component.key} style={styles.scoreRow}>
              <View style={styles.scoreInfo}>
                <Text style={styles.componentLabel}>{component.label}</Text>
                <Text style={styles.componentMax}>Maximum {component.maxScore}</Text>
              </View>
              <TextInput
                value={scores[component.key] ?? ""}
                onChangeText={(value) => updateScore(component.key, value)}
                keyboardType="decimal-pad"
                placeholder="0"
                style={styles.scoreInput}
              />
            </View>
          ))}
        </View>
      )}

      {savedResult && (
        <View style={styles.resultCard}>
          <Text style={styles.resultTitle}>Calculated result</Text>
          <Text style={styles.resultScore}>{savedResult.total ?? "—"} / {scheme?.totalMax ?? 100}</Text>
          <Text style={styles.resultGrade}>Grade {savedResult.grade || "—"} · {savedResult.remark || ""}</Text>
        </View>
      )}

      <Pressable disabled={saving || loadingClass || !scheme} onPress={() => void saveResult()} style={[styles.submit, (saving || loadingClass || !scheme) && styles.disabled]}>
        {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Save result draft</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB", gap: 12 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 18, marginBottom: 8 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9, fontSize: 11, fontWeight: "700" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  schemeCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 14, padding: 15, marginTop: 22 },
  schemeTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900" },
  schemeSubtitle: { color: "#64748B", fontSize: 11, marginTop: 4 },
  scoreRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: 1, borderTopColor: "#EDF2F6", paddingTop: 12, marginTop: 12 },
  scoreInfo: { flex: 1 },
  componentLabel: { color: "#334155", fontSize: 12, fontWeight: "800" },
  componentMax: { color: "#94A3B8", fontSize: 10, marginTop: 3 },
  scoreInput: { width: 86, borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 10, color: "#1E293B", textAlign: "center", fontWeight: "800" },
  submit: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 20 },
  submitText: { color: "#FFFFFF", fontSize: 13, fontWeight: "900" },
  disabled: { opacity: 0.55 },
  resultCard: { backgroundColor: "#DCFCE7", borderRadius: 12, padding: 15, marginTop: 15 },
  resultTitle: { color: "#166534", fontWeight: "900", fontSize: 13 },
  resultScore: { color: "#14532D", fontSize: 26, fontWeight: "900", marginTop: 6 },
  resultGrade: { color: "#166534", fontSize: 12, marginTop: 3 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  muted: { color: "#64748B", fontSize: 13 },
});
