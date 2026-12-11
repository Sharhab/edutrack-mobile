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
import { sessionStorage } from "@/services/session";

type Option = { value?: string; _id?: string; label?: string; name?: string; isCurrent?: boolean; sessionId?: string | { _id?: string } };
type Trait = { key: string; name: string };
type Rating = { traitKey: string; traitName: string; rating: number };
type Assessment = {
  psychomotor?: Rating[];
  affective?: Rating[];
  teacherComment?: string;
};
type StudentRow = {
  student: { _id: string; firstName: string; middleName?: string; lastName: string; admissionNumber: string };
  assessment: Assessment | null;
};
type Draft = { psychomotor: Record<string, number>; affective: Record<string, number>; comment: string };

const PSYCHOMOTOR: Trait[] = [
  { key: "handwriting", name: "Handwriting" },
  { key: "creativity", name: "Drawing and creativity" },
  { key: "coordination", name: "Hand-eye coordination" },
  { key: "practicalSkills", name: "Practical skills" },
  { key: "sports", name: "Sports and physical activities" },
];
const AFFECTIVE: Trait[] = [
  { key: "punctuality", name: "Punctuality" },
  { key: "honesty", name: "Honesty" },
  { key: "cooperation", name: "Cooperation" },
  { key: "respect", name: "Respect for others" },
  { key: "responsibility", name: "Responsibility" },
  { key: "selfControl", name: "Self-control" },
  { key: "initiative", name: "Initiative" },
];
const RATING_LABELS: Record<number, string> = {
  5: "Excellent",
  4: "Very good",
  3: "Good",
  2: "Fair",
  1: "Needs improvement",
};

function mapRatings(items: Rating[] | undefined): Record<string, number> {
  return Object.fromEntries((items ?? []).map((item) => [item.traitKey, item.rating]));
}

function buildRatings(traits: Trait[], values: Record<string, number>): Rating[] {
  return traits.filter((trait) => values[trait.key] != null).map((trait) => ({
    traitKey: trait.key,
    traitName: trait.name,
    rating: values[trait.key],
  }));
}

function optionValue(item: Option) { return String(item.value ?? item._id ?? ""); }
function optionLabel(item: Option) { return item.label ?? item.name ?? "Unnamed option"; }
function optionSessionId(item: Option) { return typeof item.sessionId === "string" ? item.sessionId : item.sessionId?._id ?? ""; }

function studentName(row: StudentRow) {
  return [row.student.firstName, row.student.middleName, row.student.lastName].filter(Boolean).join(" ");
}

export function TraitAssessmentScreen() {
  const [classes, setClasses] = useState<Option[]>([]);
  const [sessions, setSessions] = useState<Option[]>([]);
  const [terms, setTerms] = useState<Option[]>([]);
  const [classId, setClassId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [termId, setTermId] = useState("");
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [expandedId, setExpandedId] = useState("");
  const termRequest = useRef(0);
  const studentRequest = useRef(0);

  const token = useCallback(async () => {
    const value = await sessionStorage.getToken();
    if (!value) throw new Error("Your session has ended. Sign in again.");
    return value;
  }, []);

  const loadOptions = useCallback(async () => {
    setLoadingOptions(true);
    setError("");
    try {
      const accessToken = await token();
      const [classRows, sessionRows] = await Promise.all([
        apiRequest<Option[]>("/options/classes", { token: accessToken }),
        apiRequest<Option[]>("/options/sessions", { token: accessToken }),
      ]);
      setClasses(classRows);
      setSessions(sessionRows);
      const currentSession = sessionRows.find((item) => item.isCurrent) ?? sessionRows[0];
      setClassId((current) => current || classRows[0]?.value || "");
      setSessionId((current) => current || currentSession?.value || "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load classes and academic sessions.");
    } finally {
      setLoadingOptions(false);
    }
  }, [token]);

  useEffect(() => { void loadOptions(); }, [loadOptions]);

  const loadTerms = useCallback(async () => {
    const requestId = ++termRequest.current;
    if (!sessionId) { setTerms([]); setTermId(""); return; }
    setTerms([]);
    setTermId("");
    try {
      const accessToken = await token();
      const rows = await apiRequest<Option[]>(`/terms?sessionId=${encodeURIComponent(sessionId)}`, { token: accessToken });
      if (requestId !== termRequest.current) return;
      const scopedRows = rows.filter((item) => !optionSessionId(item) || optionSessionId(item) === sessionId);
      setTerms(scopedRows);
      const current = scopedRows.find((item) => item.isCurrent) ?? scopedRows[0];
      setTermId(current ? optionValue(current) : "");
    } catch (cause) {
      if (requestId === termRequest.current) {
        setError(cause instanceof Error ? cause.message : "Unable to load terms for this session.");
      }
    }
  }, [sessionId, token]);

  useEffect(() => { void loadTerms(); }, [loadTerms]);

  const loadStudents = useCallback(async () => {
    const requestId = ++studentRequest.current;
    if (!classId || !sessionId || !termId) {
      setStudents([]);
      setDrafts({});
      setExpandedId("");
      setLoadingStudents(false);
      return;
    }
    setLoadingStudents(true);
    setError("");
    setMessage("");
    try {
      const accessToken = await token();
      const rows = await apiRequest<StudentRow[]>(
        `/trait-assessments/class/${encodeURIComponent(classId)}?sessionId=${encodeURIComponent(sessionId)}&termId=${encodeURIComponent(termId)}`,
        { token: accessToken },
      );
      if (requestId !== studentRequest.current) return;
      setStudents(rows);
      setDrafts(Object.fromEntries(rows.map((row) => {
        const assessment = row.assessment;
        return [row.student._id, {
          psychomotor: mapRatings(assessment?.psychomotor),
          affective: mapRatings(assessment?.affective),
          comment: assessment?.teacherComment ?? "",
        }];
      })));
      setExpandedId(rows[0]?.student._id ?? "");
    } catch (cause) {
      if (requestId !== studentRequest.current) return;
      setError(cause instanceof Error ? cause.message : "Unable to load student assessments.");
      setStudents([]);
      setDrafts({});
    } finally {
      if (requestId === studentRequest.current) setLoadingStudents(false);
    }
  }, [classId, sessionId, termId, token]);

  useEffect(() => { void loadStudents(); }, [loadStudents]);

  const updateRating = useCallback((studentId: string, group: "psychomotor" | "affective", key: string, rating: number) => {
    setDrafts((current) => ({
      ...current,
      [studentId]: {
        ...(current[studentId] ?? { psychomotor: {}, affective: {}, comment: "" }),
        [group]: { ...(current[studentId]?.[group] ?? {}), [key]: rating },
      },
    }));
  }, []);

  const saveStudent = useCallback(async (row: StudentRow) => {
    const draft = drafts[row.student._id];
    if (!draft) return;
    const psychomotor = buildRatings(PSYCHOMOTOR, draft.psychomotor);
    const affective = buildRatings(AFFECTIVE, draft.affective);
    if (psychomotor.length !== PSYCHOMOTOR.length || affective.length !== AFFECTIVE.length) {
      setError(`Complete all ${PSYCHOMOTOR.length + AFFECTIVE.length} ratings for ${studentName(row)} before saving.`);
      setExpandedId(row.student._id);
      return;
    }

    setSavingId(row.student._id);
    setError("");
    setMessage("");
    try {
      const accessToken = await token();
      await apiRequest(`/trait-assessments/student/${encodeURIComponent(row.student._id)}`, {
        method: "PUT",
        token: accessToken,
        body: { classId, sessionId, termId, psychomotor, affective, teacherComment: draft.comment },
      });
      setMessage(`Assessment saved for ${studentName(row)}.`);
      setStudents((current) => current.map((item) => item.student._id === row.student._id
        ? { ...item, assessment: { psychomotor, affective, teacherComment: draft.comment } }
        : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save this student's assessment.");
    } finally {
      setSavingId("");
    }
  }, [classId, drafts, sessionId, termId, token]);

  const completedCount = useMemo(() => students.filter((row) => {
    const draft = drafts[row.student._id];
    return draft && PSYCHOMOTOR.every((trait) => draft.psychomotor[trait.key])
      && AFFECTIVE.every((trait) => draft.affective[trait.key]);
  }).length, [students, drafts]);

  if (loadingOptions) return <View style={styles.center}><ActivityIndicator size="large" color="#0B6E99" /></View>;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Trait assessments</Text>
      <Text style={styles.subtitle}>Record psychomotor and affective development for each student. Ratings are saved to the selected school term.</Text>

      <View style={styles.filters}>
        <Text style={styles.label}>Class</Text>
        <View style={styles.chips}>
          {classes.map((item) => <Pressable key={optionValue(item)} onPress={() => setClassId(optionValue(item))} style={[styles.chip, classId === optionValue(item) && styles.chipActive]}><Text style={[styles.chipText, classId === optionValue(item) && styles.chipTextActive]}>{optionLabel(item)}</Text></Pressable>)}
        </View>
        <Text style={styles.label}>Academic session</Text>
        <View style={styles.chips}>
          {sessions.map((item) => <Pressable key={optionValue(item)} onPress={() => { const value = optionValue(item); if (sessionId !== value) { setTermId(""); setTerms([]); setStudents([]); setDrafts({}); setSessionId(value); } }} style={[styles.chip, sessionId === optionValue(item) && styles.chipActive]}><Text style={[styles.chipText, sessionId === optionValue(item) && styles.chipTextActive]}>{optionLabel(item)}</Text></Pressable>)}
        </View>
        <Text style={styles.label}>Term</Text>
        <View style={styles.chips}>
          {terms.map((item) => <Pressable key={optionValue(item)} onPress={() => setTermId(optionValue(item))} style={[styles.chip, termId === optionValue(item) && styles.chipActive]}><Text style={[styles.chipText, termId === optionValue(item) && styles.chipTextActive]}>{optionLabel(item)}</Text></Pressable>)}
        </View>
      </View>

      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {!!students.length && <Text style={styles.progress}>{completedCount} of {students.length} students have complete ratings</Text>}

      {loadingStudents ? <ActivityIndicator color="#0B6E99" size="large" style={{ marginTop: 28 }} /> : students.length ? students.map((row) => {
        const id = row.student._id;
        const draft = drafts[id] ?? { psychomotor: {}, affective: {}, comment: "" };
        const expanded = expandedId === id;
        const done = PSYCHOMOTOR.every((trait) => draft.psychomotor[trait.key]) && AFFECTIVE.every((trait) => draft.affective[trait.key]);
        return (
          <View key={id} style={styles.studentCard}>
            <Pressable style={styles.studentHeader} onPress={() => setExpandedId(expanded ? "" : id)}>
              <View style={styles.studentIdentity}>
                <Text style={styles.studentName}>{studentName(row)}</Text>
                <Text style={styles.studentMeta}>{row.student.admissionNumber}</Text>
              </View>
              <Text style={[styles.status, done && styles.statusDone]}>{done ? "Complete" : "In progress"}</Text>
            </Pressable>
            {expanded && (
              <>
                <TraitGroup title="Psychomotor skills" traits={PSYCHOMOTOR} values={draft.psychomotor} onRate={(key, rating) => updateRating(id, "psychomotor", key, rating)} />
                <TraitGroup title="Affective behaviour" traits={AFFECTIVE} values={draft.affective} onRate={(key, rating) => updateRating(id, "affective", key, rating)} />
                <Text style={styles.label}>Teacher comment (optional)</Text>
                <TextInput
                  value={draft.comment}
                  onChangeText={(comment) => setDrafts((current) => ({ ...current, [id]: { ...draft, comment } }))}
                  style={[styles.input, styles.comment]}
                  placeholder="Add a short development comment"
                  multiline
                  maxLength={1000}
                  textAlignVertical="top"
                />
                <Pressable disabled={savingId === id} onPress={() => void saveStudent(row)} style={[styles.saveButton, savingId === id && styles.disabled]}>
                  {savingId === id ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>Save student assessment</Text>}
                </Pressable>
              </>
            )}
          </View>
        );
      }) : (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>{classId && termId ? "No active students found" : "Select an academic period"}</Text>
          <Text style={styles.emptyText}>Choose a class, session and term to load the students assigned to that class.</Text>
        </View>
      )}
    </ScrollView>
  );
}

function TraitGroup({ title, traits, values, onRate }: {
  title: string;
  traits: Trait[];
  values: Record<string, number>;
  onRate: (key: string, rating: number) => void;
}) {
  return (
    <View style={styles.traitGroup}>
      <Text style={styles.groupTitle}>{title}</Text>
      {traits.map((trait) => (
        <View key={trait.key} style={styles.traitRow}>
          <Text style={styles.traitName}>{trait.name}</Text>
          <View style={styles.ratingRow}>
            {[5, 4, 3, 2, 1].map((rating) => (
              <Pressable
                key={rating}
                accessibilityRole="button"
                accessibilityLabel={`${trait.name}: ${RATING_LABELS[rating]}`}
                accessibilityState={{ selected: values[trait.key] === rating }}
                onPress={() => onRate(trait.key, rating)}
                style={[styles.rating, values[trait.key] === rating && styles.ratingSelected]}
              >
                <Text style={[styles.ratingNumber, values[trait.key] === rating && styles.ratingNumberSelected]}>{rating}</Text>
              </Pressable>
            ))}
          </View>
          {!!values[trait.key] && <Text style={styles.ratingLabel}>{RATING_LABELS[values[trait.key]]}</Text>}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 18, paddingTop: 52, paddingBottom: 48 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB" },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 18 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  filters: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 14, padding: 14, marginTop: 18 },
  label: { color: "#334155", fontSize: 11, fontWeight: "800", marginTop: 13, marginBottom: 7 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: { borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#FFFFFF" },
  chipActive: { backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  chipText: { color: "#475569", fontSize: 10, fontWeight: "700" },
  chipTextActive: { color: "#075985" },
  progress: { color: "#0B6E99", fontSize: 12, fontWeight: "800", marginTop: 18 },
  studentCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 14, marginTop: 12, padding: 14 },
  studentHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  studentIdentity: { flex: 1 },
  studentName: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  studentMeta: { color: "#64748B", fontSize: 11, marginTop: 4 },
  status: { color: "#92400E", backgroundColor: "#FEF3C7", borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5, fontSize: 9, fontWeight: "900" },
  statusDone: { color: "#166534", backgroundColor: "#DCFCE7" },
  traitGroup: { marginTop: 18, borderTopWidth: 1, borderTopColor: "#EDF2F6", paddingTop: 13 },
  groupTitle: { color: "#0B6E99", fontSize: 13, fontWeight: "900", marginBottom: 6 },
  traitRow: { paddingVertical: 9 },
  traitName: { color: "#334155", fontSize: 12, fontWeight: "700", marginBottom: 8 },
  ratingRow: { flexDirection: "row", gap: 7 },
  rating: { width: 36, height: 34, borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
  ratingSelected: { backgroundColor: "#0B6E99", borderColor: "#0B6E99" },
  ratingNumber: { color: "#475569", fontSize: 12, fontWeight: "900" },
  ratingNumberSelected: { color: "#FFFFFF" },
  ratingLabel: { color: "#64748B", fontSize: 10, marginTop: 5 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 11, color: "#1E293B", fontSize: 12, backgroundColor: "#FFFFFF" },
  comment: { minHeight: 78 },
  saveButton: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 15 },
  saveText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  disabled: { opacity: 0.55 },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 13, borderWidth: 1, borderColor: "#E2EAF0", padding: 18, marginTop: 20 },
  emptyTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900" },
  emptyText: { color: "#64748B", fontSize: 12, lineHeight: 19, marginTop: 6 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
