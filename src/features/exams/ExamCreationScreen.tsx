import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type Row = Record<string, unknown> & { _id: string };
type QuestionDraft = { text: string; options: string[]; correctOptionIndex: number; marks: string };

const emptyQuestion = (): QuestionDraft => ({ text: "", options: ["", "", "", ""], correctOptionIndex: 0, marks: "1" });

export function ExamCreationScreen() {
  const router = useRouter();
  const [classes, setClasses] = useState<Row[]>([]);
  const [subjects, setSubjects] = useState<Row[]>([]);
  const [sessions, setSessions] = useState<Row[]>([]);
  const [terms, setTerms] = useState<Row[]>([]);
  const [scheme, setScheme] = useState<Record<string, unknown> | null>(null);
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [termId, setTermId] = useState("");
  const [assessmentKey, setAssessmentKey] = useState("");
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [duration, setDuration] = useState("40");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [questions, setQuestions] = useState<QuestionDraft[]>([emptyQuestion()]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const getToken = useCallback(async () => {
    const token = await sessionStorage.getToken();
    if (!token) throw new Error("Please sign in again.");
    return token;
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const token = await getToken();
        const [classRows, subjectRows, sessionRows] = await Promise.all([
          apiRequest<Row[]>("/classes", { token }),
          apiRequest<Row[]>("/subjects", { token }),
          apiRequest<Row[]>("/sessions", { token }),
        ]);
        setClasses(classRows); setSubjects(subjectRows); setSessions(sessionRows);
        const current = sessionRows.find((row) => row.isCurrent) ?? sessionRows[0];
        if (current?._id) setSessionId(current._id);
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load exam setup."); }
      finally { setLoading(false); }
    })();
  }, [getToken]);

  useEffect(() => {
    if (!sessionId) { setTerms([]); return; }
    void (async () => {
      try {
        const token = await getToken();
        const rows = await apiRequest<Row[]>(`/terms?sessionId=${encodeURIComponent(sessionId)}`, { token });
        setTerms(rows);
        const current = rows.find((row) => row.isCurrent) ?? rows[0];
        if (current?._id) setTermId(current._id);
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load terms."); }
    })();
  }, [sessionId, getToken]);

  useEffect(() => {
    if (!classId) { setScheme(null); setAssessmentKey(""); setSubjectId(""); return; }
    void (async () => {
      setError("");
      try {
        const token = await getToken();
        const result = await apiRequest<{ scheme?: Record<string, unknown> }>(`/result-scheme?classId=${encodeURIComponent(classId)}`, { token });
        setScheme(result.scheme ?? null);
        const components = Array.isArray(result.scheme?.components) ? result.scheme.components as Array<Record<string, unknown>> : [];
        const first = components.find((item) => item.enabled === true);
        setAssessmentKey(String(first?.key ?? ""));
      } catch (cause) { setScheme(null); setError(cause instanceof Error ? cause.message : "Unable to load this class's assessment scheme."); }
    })();
  }, [classId, getToken]);

  const availableSubjects = subjects.filter((subject) => {
    const ids = Array.isArray(subject.classIds) ? subject.classIds.map((v) => String(v && typeof v === "object" ? (v as Record<string, unknown>)._id ?? v : v)) : [];
    return ids.includes(classId) && subject.isActive !== false;
  });

  function updateQuestion(index: number, patch: Partial<QuestionDraft>) {
    setQuestions((current) => current.map((question, i) => i === index ? { ...question, ...patch } : question));
  }
  function updateOption(questionIndex: number, optionIndex: number, value: string) {
    setQuestions((current) => current.map((question, i) => i === questionIndex
      ? { ...question, options: question.options.map((option, j) => j === optionIndex ? value : option) }
      : question));
  }

  async function submit() {
    setError("");
    if (!title.trim() || !classId || !subjectId || !sessionId || !termId || !assessmentKey) {
      setError("Complete the exam title, class, subject, academic period and assessment component.");
      return;
    }
    const durationMinutes = Number(duration);
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 300) {
      setError("Exam duration must be between 1 and 300 minutes.");
      return;
    }
    const start = new Date(startsAt);
    const end = new Date(endsAt);
    if (!startsAt || !endsAt || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      setError("Enter valid start and end date/time values. End must be after start.");
      return;
    }
    const normalizedQuestions = questions.map((question) => ({
      text: question.text.trim(),
      options: question.options.map((option) => option.trim()),
      correctOptionIndex: question.correctOptionIndex,
      marks: Number(question.marks),
    }));
    if (!normalizedQuestions.length || normalizedQuestions.some((question) =>
      !question.text || question.options.length < 2 || question.options.some((option) => !option)
      || new Set(question.options.map((option) => option.toLowerCase())).size !== question.options.length
      || !Number.isInteger(question.marks) || question.marks < 1 || question.marks > 100
      || question.correctOptionIndex < 0 || question.correctOptionIndex >= question.options.length
    )) {
      setError("Check every question: text, unique options, a correct answer and whole-number marks are required.");
      return;
    }

    setSaving(true);
    try {
      const token = await getToken();
      await apiRequest("/cbt/exams", {
        method: "POST", token,
        body: {
          title: title.trim(), instructions: instructions.trim(), classId, subjectId, sessionId, termId,
          assessmentKey, questions: normalizedQuestions, durationMinutes,
          startsAt: start.toISOString(), endsAt: end.toISOString(),
          shuffleQuestions, shuffleOptions,
        },
      });
      router.replace("/(admin)/exams");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to create examination."); }
    finally { setSaving(false); }
  }

  const components = Array.isArray(scheme?.components) ? scheme.components as Array<Record<string, unknown>> : [];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.brand}>EduTrack CBT</Text>
      <Text style={styles.title}>Create examination</Text>
      <Text style={styles.subtitle}>New exams are saved as drafts. The server validates class, subject assignment and the school's assessment scheme before creation.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : (
        <>
          <Text style={styles.label}>Exam title *</Text>
          <TextInput value={title} onChangeText={setTitle} style={styles.input} placeholder="e.g. First Term Mathematics CBT" />
          <Text style={styles.label}>Instructions</Text>
          <TextInput value={instructions} onChangeText={setInstructions} style={[styles.input, styles.multiline]} multiline placeholder="Instructions for students" />
          <Text style={styles.label}>Class *</Text>
          <View style={styles.chips}>{classes.map((row) => <Pressable key={row._id} onPress={() => setClassId(row._id)}><Text style={[styles.chip, classId === row._id && styles.chipActive]}>{String(row.name)}</Text></Pressable>)}</View>
          <Text style={styles.label}>Subject assigned to selected class *</Text>
          <View style={styles.chips}>{availableSubjects.map((row) => <Pressable key={row._id} onPress={() => setSubjectId(row._id)}><Text style={[styles.chip, subjectId === row._id && styles.chipActive]}>{String(row.name)}</Text></Pressable>)}</View>
          {!!classId && !availableSubjects.length && <Text style={styles.hint}>No active subjects are assigned to this class. Assign a subject before creating an exam.</Text>}
          <Text style={styles.label}>Academic session *</Text>
          <View style={styles.chips}>{sessions.map((row) => <Pressable key={row._id} onPress={() => setSessionId(row._id)}><Text style={[styles.chip, sessionId === row._id && styles.chipActive]}>{String(row.name)}</Text></Pressable>)}</View>
          <Text style={styles.label}>Academic term *</Text>
          <View style={styles.chips}>{terms.map((row) => <Pressable key={row._id} onPress={() => setTermId(row._id)}><Text style={[styles.chip, termId === row._id && styles.chipActive]}>{String(row.name)}</Text></Pressable>)}</View>
          <Text style={styles.label}>Assessment component *</Text>
          <View style={styles.chips}>{components.filter((item) => item.enabled === true).map((item) => <Pressable key={String(item.key)} onPress={() => setAssessmentKey(String(item.key))}><Text style={[styles.chip, assessmentKey === item.key && styles.chipActive]}>{String(item.label)} · max {String(item.maxScore)}</Text></Pressable>)}</View>
          {classId && !scheme && <Text style={styles.hint}>Configure an assessment scheme for this class before creating a CBT exam.</Text>}
          <Text style={styles.label}>Duration (minutes)</Text>
          <TextInput value={duration} onChangeText={setDuration} style={styles.input} keyboardType="number-pad" />
          <Text style={styles.label}>Start date/time (ISO or local date/time)</Text>
          <TextInput value={startsAt} onChangeText={setStartsAt} style={styles.input} placeholder="2026-12-10T09:00:00+01:00" autoCapitalize="none" />
          <Text style={styles.label}>End date/time</Text>
          <TextInput value={endsAt} onChangeText={setEndsAt} style={styles.input} placeholder="2026-12-10T10:00:00+01:00" autoCapitalize="none" />
          <View style={styles.chips}>
            <Pressable onPress={() => setShuffleQuestions((v) => !v)}><Text style={[styles.chip, shuffleQuestions && styles.chipActive]}>Shuffle questions: {shuffleQuestions ? "On" : "Off"}</Text></Pressable>
            <Pressable onPress={() => setShuffleOptions((v) => !v)}><Text style={[styles.chip, shuffleOptions && styles.chipActive]}>Shuffle options: {shuffleOptions ? "On" : "Off"}</Text></Pressable>
          </View>

          <Text style={styles.sectionTitle}>Questions ({questions.length}/200)</Text>
          {questions.map((question, index) => (
            <View key={index} style={styles.question}>
              <View style={styles.questionHeader}><Text style={styles.questionTitle}>Question {index + 1}</Text>{questions.length > 1 && <Pressable onPress={() => setQuestions((current) => current.filter((_, i) => i !== index))}><Text style={styles.remove}>Remove</Text></Pressable>}</View>
              <TextInput value={question.text} onChangeText={(v) => updateQuestion(index, { text: v })} style={[styles.input, styles.multiline]} multiline placeholder="Enter question text" />
              {question.options.map((option, optionIndex) => (
                <View key={optionIndex} style={styles.optionRow}>
                  <TextInput value={option} onChangeText={(v) => updateOption(index, optionIndex, v)} style={[styles.input, styles.optionInput]} placeholder={`Option ${String.fromCharCode(65 + optionIndex)}`} />
                  <Pressable onPress={() => updateQuestion(index, { correctOptionIndex: optionIndex })}><Text style={[styles.correct, question.correctOptionIndex === optionIndex && styles.correctSelected]}>{question.correctOptionIndex === optionIndex ? "Correct" : "Set correct"}</Text></Pressable>
                </View>
              ))}
              <Text style={styles.label}>Marks</Text>
              <TextInput value={question.marks} onChangeText={(v) => updateQuestion(index, { marks: v })} style={styles.input} keyboardType="number-pad" />
            </View>
          ))}
          <Pressable disabled={questions.length >= 200} onPress={() => setQuestions((current) => [...current, emptyQuestion()])} style={styles.add}><Text style={styles.addText}>+ Add question</Text></Pressable>
          <Pressable disabled={saving} onPress={() => void submit()} style={[styles.submit, saving && styles.disabled]}>{saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Save exam as draft</Text>}</Pressable>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 50 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 16, marginBottom: 7 },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 12, color: "#1E293B", fontSize: 13 },
  multiline: { minHeight: 75, textAlignVertical: "top" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 6 },
  chip: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, fontSize: 10, fontWeight: "800" },
  chipActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  hint: { color: "#92400E", fontSize: 11, lineHeight: 17, marginTop: 8 },
  sectionTitle: { color: "#1E293B", fontSize: 17, fontWeight: "900", marginTop: 24, marginBottom: 10 },
  question: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 13, marginTop: 10 },
  questionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  questionTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  remove: { color: "#B91C1C", fontSize: 11, fontWeight: "900" },
  optionRow: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 8 },
  optionInput: { flex: 1 },
  correct: { color: "#64748B", fontSize: 10, fontWeight: "800" },
  correctSelected: { color: "#166534" },
  add: { borderWidth: 1, borderColor: "#0B6E99", borderStyle: "dashed", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 14 },
  addText: { color: "#0B6E99", fontSize: 12, fontWeight: "900" },
  submit: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 20 },
  submitText: { color: "#FFFFFF", fontWeight: "900" },
  disabled: { opacity: 0.55 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
