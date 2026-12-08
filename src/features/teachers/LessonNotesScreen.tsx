import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";
import { useAuth } from "@/contexts/AuthContext";

type Option = { value: string; label: string; name?: string; isCurrent?: boolean; sessionId?: string };
type AssignedSubject = Option & { classIds?: Array<string | { _id?: string }> };
type LessonContent = {
  previousKnowledge: string;
  learningObjectives: string[];
  instructionalMaterials: string[];
  introduction: string;
  lessonDevelopment: Array<{ stage: string; teacherActivities: string; learnerActivities: string }>;
  evaluationQuestions: string[];
  conclusion: string;
  assignment: string;
};
type LessonDraft = {
  _id?: string;
  sessionId: string;
  termId: string;
  classId: string;
  subjectId: string;
  topic: string;
  week: number | null;
  durationMinutes: number;
  curriculumRequirements: string;
  content: LessonContent;
  status?: string;
};
type SavedNote = { _id: string; topic: string; classId?: { name?: string }; subjectId?: { name?: string; code?: string }; updatedAt?: string };

const emptyContent: LessonContent = {
  previousKnowledge: "",
  learningObjectives: [],
  instructionalMaterials: [],
  introduction: "",
  lessonDevelopment: [],
  evaluationQuestions: [],
  conclusion: "",
  assignment: "",
};

const lines = (items: string[]) => items.join("\n");
const fromLines = (value: string) => value.split("\n").map((item) => item.trim()).filter(Boolean);

export function LessonNotesScreen() {
  const { user } = useAuth();
  const [classes, setClasses] = useState<Option[]>([]);
  const [subjects, setSubjects] = useState<AssignedSubject[]>([]);
  const [teacherSubjects, setTeacherSubjects] = useState<AssignedSubject[]>([]);
  const [sessions, setSessions] = useState<Option[]>([]);
  const [terms, setTerms] = useState<Option[]>([]);
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [termId, setTermId] = useState("");
  const [topic, setTopic] = useState("");
  const [week, setWeek] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("40");
  const [curriculumRequirements, setCurriculumRequirements] = useState("");
  const [learningObjectives, setLearningObjectives] = useState("");
  const [draft, setDraft] = useState<LessonDraft | null>(null);
  const [savedNotes, setSavedNotes] = useState<SavedNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const getToken = useCallback(async () => {
    const value = await sessionStorage.getToken();
    if (!value) throw new Error("Please sign in again.");
    return value;
  }, []);

  const loadOptions = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true); setError("");
    try {
      const token = await getToken();
      const context = await apiRequest<{
        classes: Array<{ _id: string; name: string }>;
        subjects: Array<{ _id: string; name: string; code?: string; classIds?: Array<string | { _id?: string }> }>;
        sessions: Array<{ _id: string; name: string; isCurrent?: boolean }>;
        session?: { _id: string; name: string } | null;
      }>("/results/teacher/results/context", { token });
      const classRows = (context.classes ?? []).map((item) => ({ value: item._id, label: item.name }));
      const sessionRows = (context.sessions ?? []).map((item) => ({ value: item._id, label: item.name, isCurrent: item.isCurrent }));
      const subjectRows: AssignedSubject[] = (context.subjects ?? []).map((item) => ({
        value: item._id, label: item.name, name: item.name, classIds: item.classIds ?? [],
      }));
      setClasses(classRows);
      setSessions(sessionRows);
      setTeacherSubjects(subjectRows);
      const currentSession = context.session
        ? sessionRows.find((item) => item.value === context.session?._id)
        : sessionRows.find((item) => item.isCurrent) ?? sessionRows[0];
      setClassId((value) => classRows.some((item) => item.value === value) ? value : classRows[0]?.value ?? "");
      setSessionId((value) => value || currentSession?.value || "");
      setTermId("");
      const list = await apiRequest<{ lessonNotes: SavedNote[] }>("/lesson-notes", { token });
      setSavedNotes(list.lessonNotes ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load lesson-note setup.");
    } finally { setLoading(false); }
  }, [user?.id, getToken]);

  useEffect(() => { void loadOptions(); }, [loadOptions]);

  useEffect(() => {
    let active = true;
    async function loadTermsForSession() {
      if (!sessionId) { setTerms([]); setTermId(""); return; }
      try {
        const token = await getToken();
        const rows = await apiRequest<Array<{ _id: string; name: string; isCurrent?: boolean }>>(
          `/terms?sessionId=${encodeURIComponent(sessionId)}`, { token },
        );
        if (!active) return;
        const mapped = rows.map((item) => ({
          value: item._id, label: item.name, name: item.name,
          isCurrent: item.isCurrent, sessionId,
        }));
        setTerms(mapped);
        setTermId((current) => mapped.some((item) => item.value === current)
          ? current
          : mapped.find((item) => item.isCurrent)?.value ?? mapped[0]?.value ?? "");
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load academic terms.");
      }
    }
    void loadTermsForSession();
    return () => { active = false; };
  }, [sessionId, getToken]);

  useEffect(() => {
    let active = true;
    async function loadSubjects() {
      if (!classId) { setSubjects([]); setSubjectId(""); return; }
      const rows = teacherSubjects.filter((item) =>
        (item.classIds ?? []).some((id) =>
          String(typeof id === "string" ? id : id?._id ?? "") === classId
        )
      );
      if (active) {
        setSubjects(rows);
        setSubjectId((current) => rows.some((item) => item.value === current) ? current : rows[0]?.value ?? "");
      }
    }
    void loadSubjects();
    return () => { active = false; };
  }, [classId, teacherSubjects]);

  function updateContent<K extends keyof LessonContent>(key: K, value: LessonContent[K]) {
    setDraft((current) => current ? { ...current, content: { ...current.content, [key]: value } } : current);
  }

  async function generate() {
    setError(""); setMessage(""); setDraft(null);
    const duration = Number(durationMinutes);
    const weekNumber = week.trim() ? Number(week) : null;
    if (!sessionId || !termId || !classId || !subjectId || topic.trim().length < 2) {
      setError("Select the academic period, class, subject and enter a lesson topic.");
      return;
    }
    if (!Number.isInteger(duration) || duration < 10 || duration > 240 || (weekNumber !== null && (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 20))) {
      setError("Duration must be 10–240 minutes and week must be 1–20.");
      return;
    }
    setGenerating(true);
    try {
      const token = await getToken();
      const result = await apiRequest<{ lessonNote: LessonDraft }>("/lesson-notes/generate", {
        method: "POST", token,
        body: {
          sessionId, termId, classId, subjectId,
          topic: topic.trim(),
          week: weekNumber,
          durationMinutes: duration,
          curriculumRequirements: curriculumRequirements.trim(),
          learningObjectives: fromLines(learningObjectives),
        },
      });
      setDraft(result.lessonNote);
      setMessage("AI lesson note generated. Review and edit the content before saving.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to generate lesson note.");
    } finally { setGenerating(false); }
  }

  async function save() {
    if (!draft || draft._id) return;
    setSaving(true); setError(""); setMessage("");
    try {
      const token = await getToken();
      const result = await apiRequest<{ lessonNote: { _id: string } }>("/lesson-notes", {
        method: "POST", token,
        body: {
          sessionId: draft.sessionId,
          termId: draft.termId,
          classId: draft.classId,
          subjectId: draft.subjectId,
          topic: draft.topic,
          week: draft.week,
          durationMinutes: draft.durationMinutes,
          curriculumRequirements: draft.curriculumRequirements,
          content: draft.content,
        },
      });
      setMessage("Lesson note saved successfully.");
      setDraft(null);
      const list = await apiRequest<{ lessonNotes: SavedNote[] }>("/lesson-notes", { token });
      setSavedNotes(list.lessonNotes ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save lesson note.");
    } finally { setSaving(false); }
  }

  async function openSaved(id: string) {
    setError(""); setMessage("");
    try {
      const token = await getToken();
      const result = await apiRequest<{ lessonNote: LessonDraft }>("/lesson-notes/" + encodeURIComponent(id), { token });
      setDraft(result.lessonNote);
      setTopic(result.lessonNote.topic);
      setMessage("Saved lesson note opened. Review the content below.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to open lesson note.");
    }
  }

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color="#0B6E99" /></View>;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>AI lesson notes</Text>
      <Text style={styles.subtitle}>Generate a structured lesson note using your assigned class and subject. Review the draft before saving it.</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Lesson details</Text>
        <Text style={styles.label}>Academic session</Text>
        <View style={styles.chips}>{sessions.map((item) => <Pressable key={item.value} onPress={() => setSessionId(item.value)} style={[styles.chip, sessionId === item.value && styles.chipActive]}><Text style={[styles.chipText, sessionId === item.value && styles.chipTextActive]}>{item.label}</Text></Pressable>)}</View>
        <Text style={styles.label}>Term</Text>
        <View style={styles.chips}>{terms.filter((item) => !item.sessionId || item.sessionId === sessionId).map((item) => <Pressable key={item.value} onPress={() => setTermId(item.value)} style={[styles.chip, termId === item.value && styles.chipActive]}><Text style={[styles.chipText, termId === item.value && styles.chipTextActive]}>{item.name ?? item.label}</Text></Pressable>)}</View>
        <Text style={styles.label}>Class</Text>
        <View style={styles.chips}>{classes.map((item) => <Pressable key={item.value} onPress={() => setClassId(item.value)} style={[styles.chip, classId === item.value && styles.chipActive]}><Text style={[styles.chipText, classId === item.value && styles.chipTextActive]}>{item.label}</Text></Pressable>)}</View>
        <Text style={styles.label}>Assigned subject</Text>
        <View style={styles.chips}>{subjects.map((item) => <Pressable key={item.value} onPress={() => setSubjectId(item.value)} style={[styles.chip, subjectId === item.value && styles.chipActive]}><Text style={[styles.chipText, subjectId === item.value && styles.chipTextActive]}>{item.label}</Text></Pressable>)}</View>
        <Text style={styles.label}>Topic *</Text>
        <TextInput value={topic} onChangeText={setTopic} style={styles.input} placeholder="e.g. Fractions and decimals" />
        <View style={styles.row}>
          <View style={styles.field}><Text style={styles.label}>Week (1–20)</Text><TextInput value={week} onChangeText={setWeek} keyboardType="number-pad" style={styles.input} placeholder="Optional" /></View>
          <View style={styles.field}><Text style={styles.label}>Duration (minutes)</Text><TextInput value={durationMinutes} onChangeText={setDurationMinutes} keyboardType="number-pad" style={styles.input} /></View>
        </View>
        <Text style={styles.label}>Curriculum requirements (optional)</Text>
        <TextInput value={curriculumRequirements} onChangeText={setCurriculumRequirements} style={[styles.input, styles.multiline]} multiline placeholder="Enter curriculum objectives or standards" />
        <Text style={styles.label}>Learning objectives (one per line)</Text>
        <TextInput value={learningObjectives} onChangeText={setLearningObjectives} style={[styles.input, styles.multiline]} multiline placeholder={"Understand the topic\nApply the concept to examples"} />
        <Pressable disabled={generating} onPress={() => void generate()} style={[styles.primary, generating && styles.disabled]}>{generating ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Generate lesson note</Text>}</Pressable>
      </View>

      {draft && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Review generated lesson note</Text>
          <EditableField label="Previous knowledge" value={draft.content.previousKnowledge} onChange={(value) => updateContent("previousKnowledge", value)} />
          <EditableField label="Learning objectives (one per line)" value={lines(draft.content.learningObjectives)} onChange={(value) => updateContent("learningObjectives", fromLines(value))} />
          <EditableField label="Instructional materials (one per line)" value={lines(draft.content.instructionalMaterials)} onChange={(value) => updateContent("instructionalMaterials", fromLines(value))} />
          <EditableField label="Introduction" value={draft.content.introduction} onChange={(value) => updateContent("introduction", value)} />
          {draft.content.lessonDevelopment.map((stage, index) => (
            <View key={index} style={styles.stage}>
              <Text style={styles.stageTitle}>Lesson stage {index + 1}</Text>
              <EditableField label="Stage" value={stage.stage} onChange={(value) => setDraft((current) => current ? ({ ...current, content: { ...current.content, lessonDevelopment: current.content.lessonDevelopment.map((item, i) => i === index ? { ...item, stage: value } : item) } }) : current)} />
              <EditableField label="Teacher activities" value={stage.teacherActivities} onChange={(value) => setDraft((current) => current ? ({ ...current, content: { ...current.content, lessonDevelopment: current.content.lessonDevelopment.map((item, i) => i === index ? { ...item, teacherActivities: value } : item) } }) : current)} />
              <EditableField label="Learner activities" value={stage.learnerActivities} onChange={(value) => setDraft((current) => current ? ({ ...current, content: { ...current.content, lessonDevelopment: current.content.lessonDevelopment.map((item, i) => i === index ? { ...item, learnerActivities: value } : item) } }) : current)} />
            </View>
          ))}
          <EditableField label="Evaluation questions (one per line)" value={lines(draft.content.evaluationQuestions)} onChange={(value) => updateContent("evaluationQuestions", fromLines(value))} />
          <EditableField label="Conclusion" value={draft.content.conclusion} onChange={(value) => updateContent("conclusion", value)} />
          <EditableField label="Assignment" value={draft.content.assignment} onChange={(value) => updateContent("assignment", value)} />
          {!draft._id ? (
            <Pressable disabled={saving} onPress={() => void save()} style={[styles.primary, saving && styles.disabled]}>{saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Save reviewed lesson note</Text>}</Pressable>
          ) : <Text style={styles.helper}>This lesson note is already saved. Editing saved notes will be enabled when the API provides an update endpoint.</Text>}
        </View>
      )}

      <Text style={styles.sectionTitle}>My saved lesson notes</Text>
      {savedNotes.map((note) => (
        <Pressable key={note._id} onPress={() => void openSaved(note._id)} style={styles.savedNote}>
          <Text style={styles.savedTitle}>{note.topic}</Text>
          <Text style={styles.savedMeta}>{note.classId?.name ?? "Class"} · {note.subjectId?.name ?? "Subject"}</Text>
          <Text style={styles.open}>Open saved note →</Text>
        </Pressable>
      ))}
      {!savedNotes.length && <Text style={styles.helper}>No saved lesson notes yet.</Text>}
    </ScrollView>
  );
}

function EditableField({ label, value, onChange, editable = true }: { label: string; value: string; onChange: (value: string) => void; editable?: boolean }) {
  return <View><Text style={styles.label}>{label}</Text><TextInput value={value} onChangeText={onChange} editable={editable} style={[styles.input, styles.multiline]} multiline textAlignVertical="top" /></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 18, paddingTop: 52, paddingBottom: 48 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB" },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 26, fontWeight: "900", marginTop: 18 },
  subtitle: { color: "#64748B", fontSize: 12, lineHeight: 19, marginTop: 6 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 14, marginTop: 16 },
  sectionTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900", marginTop: 20, marginBottom: 9 },
  label: { color: "#475569", fontSize: 11, fontWeight: "800", marginTop: 13, marginBottom: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: { borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7, backgroundColor: "#FFFFFF" },
  chipActive: { borderColor: "#0B6E99", backgroundColor: "#DFF2FA" },
  chipText: { color: "#475569", fontSize: 10, fontWeight: "700" },
  chipTextActive: { color: "#075985" },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 12, backgroundColor: "#FFFFFF" },
  multiline: { minHeight: 80 },
  row: { flexDirection: "row", gap: 9 },
  field: { flex: 1 },
  primary: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 16 },
  primaryText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  stage: { backgroundColor: "#F8FAFC", borderRadius: 10, padding: 11, marginTop: 12 },
  stageTitle: { color: "#0B6E99", fontSize: 12, fontWeight: "900" },
  savedNote: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 11, padding: 13, marginTop: 8 },
  savedTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  savedMeta: { color: "#64748B", fontSize: 10, marginTop: 5 },
  open: { color: "#0B6E99", fontSize: 10, fontWeight: "900", marginTop: 8 },
  helper: { color: "#64748B", fontSize: 11, marginTop: 9 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
