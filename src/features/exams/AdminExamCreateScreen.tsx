import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type Item = { _id: string; name: string; isCurrent?: boolean; sessionId?: string; classIds?: string[] };
type SchemeComponent = { key: string; label: string; maxScore: number; enabled: boolean };
type Question = { text: string; options: string[]; correctOptionIndex: number; marks: string };

const newQuestion = (): Question => ({
  text: "",
  options: ["", "", "", ""],
  correctOptionIndex: 0,
  marks: "1",
});

export function AdminExamCreateScreen() {
  const { user } = useAuth();
  const params = useLocalSearchParams<{ examId?: string }>();
  const examId = typeof params.examId === "string" ? params.examId : typeof params.id === "string" ? params.id : undefined;
  const [classes, setClasses] = useState<Item[]>([]);
  const [subjects, setSubjects] = useState<Item[]>([]);
  const [sessions, setSessions] = useState<Item[]>([]);
  const [terms, setTerms] = useState<Item[]>([]);
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [termId, setTermId] = useState("");
  const [assessmentKey, setAssessmentKey] = useState("");
  const [components, setComponents] = useState<SchemeComponent[]>([]);
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("45");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [questions, setQuestions] = useState<Question[]>([newQuestion()]);
  const [loading, setLoading] = useState(true);
  const [loadingScheme, setLoadingScheme] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [examLoaded, setExamLoaded] = useState(false);

  const availableSubjects = useMemo(() => subjects.filter((item) =>
    !item.classIds?.length || item.classIds.some((id) => String(id) === classId)
  ), [subjects, classId]);

  const loadOptions = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [classRows, subjectRows, sessionRows, termRows] = await Promise.all([
        apiRequest<Item[]>("/classes", { token }),
        apiRequest<Item[]>("/subjects", { token }),
        apiRequest<Item[]>("/sessions", { token }),
        apiRequest<Item[]>("/terms", { token }),
      ]);
      setClasses(classRows);
      setSubjects(subjectRows);
      setSessions(sessionRows);
      setTerms(termRows);
      setClassId(classRows[0]?._id ?? "");
      const currentSession = sessionRows.find((item) => item.isCurrent) ?? sessionRows[0];
      setSessionId(currentSession?._id ?? "");
      const currentTerm = termRows.find((item) => item.isCurrent && (!item.sessionId || item.sessionId === currentSession?._id))
        ?? termRows.find((item) => !item.sessionId || item.sessionId === currentSession?._id)
        ?? termRows[0];
      setTermId(currentTerm?._id ?? "");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load exam setup options.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void loadOptions(); }, [loadOptions]);

  useEffect(() => {
    if (loading || !examId || examLoaded) return;
    let active = true;
    async function loadDraft() {
      try {
        const token = await sessionStorage.getToken();
        if (!token) throw new Error("Please sign in again.");
        const exam = await apiRequest<{
          title: string;
          instructions?: string;
          classId: string;
          subjectId: string;
          sessionId: string;
          termId: string;
          assessmentKey?: string;
          questions: Array<{ text: string; options: string[]; correctOptionIndex: number; marks: number }>;
          durationMinutes: number;
          startsAt: string;
          endsAt: string;
          shuffleQuestions?: boolean;
          shuffleOptions?: boolean;
        }>(`/cbt/exams/${encodeURIComponent(examId)}/edit`, { token });
        if (!active) return;
        setTitle(exam.title);
        setInstructions(exam.instructions ?? "");
        setClassId(String(exam.classId));
        setSubjectId(String(exam.subjectId));
        setSessionId(String(exam.sessionId));
        setTermId(String(exam.termId));
        setAssessmentKey(exam.assessmentKey ?? "");
        setQuestions(exam.questions.map((question) => ({
          text: question.text,
          options: [...question.options],
          correctOptionIndex: question.correctOptionIndex,
          marks: String(question.marks),
        })));
        setDurationMinutes(String(exam.durationMinutes));
        setStartsAt(new Date(exam.startsAt).toISOString());
        setEndsAt(new Date(exam.endsAt).toISOString());
        setShuffleQuestions(Boolean(exam.shuffleQuestions));
        setShuffleOptions(Boolean(exam.shuffleOptions));
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load draft examination.");
      } finally {
        if (active) setExamLoaded(true);
      }
    }
    void loadDraft();
    return () => { active = false; };
  }, [loading, examId, examLoaded]);

  const loadScheme = useCallback(async () => {
    if (!classId) return;
    setLoadingScheme(true);
    setComponents([]);
    setAssessmentKey("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<{ scheme: { components: SchemeComponent[] } | null }>(
        `/result-scheme?classId=${encodeURIComponent(classId)}`,
        { token },
      );
      const enabled = (result.scheme?.components ?? []).filter((item) => item.enabled);
      setComponents(enabled);
      setAssessmentKey((current) => enabled.some((item) => item.key === current) ? current : enabled[0]?.key ?? "");
      if (!enabled.length) setError("No enabled assessment components are configured for this class.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load assessment components.");
    } finally {
      setLoadingScheme(false);
    }
  }, [classId]);

  useEffect(() => { void loadScheme(); }, [loadScheme]);

  function updateQuestion(index: number, key: keyof Question, value: string | number | string[]) {
    setQuestions((current) => current.map((question, i) => i === index ? { ...question, [key]: value } : question));
  }

  function updateOption(questionIndex: number, optionIndex: number, value: string) {
    setQuestions((current) => current.map((question, i) => i === questionIndex
      ? { ...question, options: question.options.map((option, j) => j === optionIndex ? value : option) }
      : question));
  }

  function addOption(questionIndex: number) {
    setQuestions((current) => current.map((question, i) => i === questionIndex && question.options.length < 6
      ? { ...question, options: [...question.options, ""] }
      : question));
  }

  function removeOption(questionIndex: number, optionIndex: number) {
    setQuestions((current) => current.map((question, i) => {
      if (i !== questionIndex || question.options.length <= 2) return question;
      const options = question.options.filter((_, j) => j !== optionIndex);
      let correctOptionIndex = question.correctOptionIndex;
      if (correctOptionIndex === optionIndex) correctOptionIndex = 0;
      else if (correctOptionIndex > optionIndex) correctOptionIndex -= 1;
      return { ...question, options, correctOptionIndex };
    }));
  }

  async function saveExam() {
    setError("");
    setMessage("");
    const duration = Number(durationMinutes);
    const start = new Date(startsAt);
    const end = new Date(endsAt);
    if (!title.trim() || !classId || !subjectId || !sessionId || !termId || !assessmentKey) {
      setError("Complete the exam title, class, subject, academic period and assessment component.");
      return;
    }
    if (!Number.isInteger(duration) || duration < 1 || duration > 300 || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      setError("Enter a valid duration and start/end date-time. The end must be after the start.");
      return;
    }
    if (!questions.length || questions.length > 200) {
      setError("An exam must contain between 1 and 200 questions.");
      return;
    }
    for (let i = 0; i < questions.length; i++) {
      const question = questions[i];
      const options = question.options.map((item) => item.trim());
      const marks = Number(question.marks);
      if (!question.text.trim() || options.length < 2 || options.length > 6 || options.some((item) => !item) || new Set(options.map((item) => item.toLowerCase())).size !== options.length || !Number.isInteger(marks) || marks < 1 || marks > 100 || question.correctOptionIndex < 0 || question.correctOptionIndex >= options.length) {
        setError(`Check question ${i + 1}: text, unique options, correct answer and whole-number marks are required.`);
        return;
      }
    }

    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(examId ? `/cbt/exams/${encodeURIComponent(examId)}` : "/cbt/exams", {
        method: examId ? "PUT" : "POST",
        token,
        body: {
          title: title.trim(),
          instructions: instructions.trim(),
          classId,
          subjectId,
          sessionId,
          termId,
          assessmentKey,
          questions: questions.map((question) => ({
            ...question,
            options: question.options.map((item) => item.trim()),
            marks: Number(question.marks),
          })),
          durationMinutes: duration,
          startsAt: start.toISOString(),
          endsAt: end.toISOString(),
          shuffleQuestions,
          shuffleOptions,
        },
      });
      setMessage(examId ? "Draft examination updated successfully." : "Exam created as a draft. Review it in CBT management before publishing.");
      if (!examId) {
        setTitle("");
        setInstructions("");
        setQuestions([newQuestion()]);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to create examination.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <View style={styles.center}><ActivityIndicator color="#0B6E99" size="large" /></View>;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>{examId ? "Edit draft examination" : "Create CBT examination"}</Text>
      <Text style={styles.subtitle}>New exams are saved as drafts. The server checks class, subject, session, term and assessment component before saving.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Exam details</Text>
        <Text style={styles.label}>Exam title</Text>
        <TextInput value={title} onChangeText={setTitle} style={styles.input} placeholder="e.g. First Term Mathematics CBT" />
        <Text style={styles.label}>Instructions</Text>
        <TextInput value={instructions} onChangeText={setInstructions} style={styles.input} placeholder="Instructions for students" multiline />
        <Text style={styles.label}>Class</Text>
        <View style={styles.choices}>{classes.map((item) => <Pressable key={item._id} onPress={() => setClassId(item._id)}><Text style={[styles.choice, classId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>)}</View>
        <Text style={styles.label}>Subject</Text>
        <View style={styles.choices}>{availableSubjects.map((item) => <Pressable key={item._id} onPress={() => setSubjectId(item._id)}><Text style={[styles.choice, subjectId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>)}</View>
        <Text style={styles.label}>Session</Text>
        <View style={styles.choices}>{sessions.map((item) => <Pressable key={item._id} onPress={() => setSessionId(item._id)}><Text style={[styles.choice, sessionId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>)}</View>
        <Text style={styles.label}>Term</Text>
        <View style={styles.choices}>{terms.filter((item) => !item.sessionId || item.sessionId === sessionId).map((item) => <Pressable key={item._id} onPress={() => setTermId(item._id)}><Text style={[styles.choice, termId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>)}</View>
        <Text style={styles.label}>Assessment component</Text>
        {loadingScheme ? <ActivityIndicator color="#0B6E99" /> : <View style={styles.choices}>{components.map((item) => <Pressable key={item.key} onPress={() => setAssessmentKey(item.key)}><Text style={[styles.choice, assessmentKey === item.key && styles.choiceActive]}>{item.label} · {item.maxScore}</Text></Pressable>)}</View>}
        <Text style={styles.label}>Duration (minutes)</Text>
        <TextInput value={durationMinutes} onChangeText={setDurationMinutes} keyboardType="number-pad" style={styles.input} />
        <Text style={styles.label}>Start date and time (ISO 8601 with timezone)</Text>
        <TextInput value={startsAt} onChangeText={setStartsAt} style={styles.input} placeholder="2026-12-04T09:00:00+01:00" autoCapitalize="none" />
        <Text style={styles.label}>End date and time (ISO 8601 with timezone)</Text>
        <TextInput value={endsAt} onChangeText={setEndsAt} style={styles.input} placeholder="2026-12-04T10:00:00+01:00" autoCapitalize="none" />
        <View style={styles.switchRow}><Text style={styles.switchLabel}>Shuffle questions</Text><Switch value={shuffleQuestions} onValueChange={setShuffleQuestions} /></View>
        <View style={styles.switchRow}><Text style={styles.switchLabel}>Shuffle options</Text><Switch value={shuffleOptions} onValueChange={setShuffleOptions} /></View>
      </View>

      <Text style={styles.sectionTitle}>Questions ({questions.length})</Text>
      {questions.map((question, index) => (
        <View key={index} style={styles.card}>
          <View style={styles.questionHeader}>
            <Text style={styles.questionTitle}>Question {index + 1}</Text>
            {questions.length > 1 && <Pressable onPress={() => setQuestions((current) => current.filter((_, i) => i !== index))}><Text style={styles.remove}>Remove</Text></Pressable>}
          </View>
          <Text style={styles.label}>Question text</Text>
          <TextInput value={question.text} onChangeText={(value) => updateQuestion(index, "text", value)} style={styles.input} multiline placeholder="Enter question" />
          <Text style={styles.label}>Options (select the correct answer)</Text>
          {question.options.map((option, optionIndex) => (
            <View key={optionIndex} style={styles.optionRow}>
              <Pressable onPress={() => updateQuestion(index, "correctOptionIndex", optionIndex)}><Text style={[styles.correct, question.correctOptionIndex === optionIndex && styles.correctActive]}>{String.fromCharCode(65 + optionIndex)} {question.correctOptionIndex === optionIndex ? "✓" : "○"}</Text></Pressable>
              <TextInput value={option} onChangeText={(value) => updateOption(index, optionIndex, value)} style={[styles.input, styles.optionInput]} placeholder={`Option ${optionIndex + 1}`} />
              {question.options.length > 2 && <Pressable onPress={() => removeOption(index, optionIndex)}><Text style={styles.remove}>×</Text></Pressable>}
            </View>
          ))}
          {question.options.length < 6 && <Pressable onPress={() => addOption(index)} style={styles.addOption}><Text style={styles.addText}>+ Add option</Text></Pressable>}
          <Text style={styles.label}>Marks</Text>
          <TextInput value={question.marks} onChangeText={(value) => updateQuestion(index, "marks", value)} keyboardType="number-pad" style={styles.input} />
        </View>
      ))}
      <Pressable onPress={() => setQuestions((current) => [...current, newQuestion()])} style={styles.addQuestion}><Text style={styles.addText}>+ Add question</Text></Pressable>
      <Pressable disabled={saving || loadingScheme || !components.length} onPress={() => void saveExam()} style={[styles.primaryButton, (saving || loadingScheme || !components.length) && styles.disabled]}>
        {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>{examId ? "Save draft changes" : "Save exam as draft"}</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB" },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 26, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 12, lineHeight: 19, marginTop: 6 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 15, marginTop: 13 },
  sectionTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900", marginTop: 20, marginBottom: 7 },
  label: { color: "#475569", fontSize: 11, fontWeight: "800", marginTop: 13, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 12 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  choice: { color: "#475569", backgroundColor: "#F1F5F9", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7, fontSize: 10, fontWeight: "800" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA" },
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 13 },
  switchLabel: { color: "#334155", fontSize: 11, fontWeight: "800" },
  questionHeader: { flexDirection: "row", justifyContent: "space-between" },
  questionTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  remove: { color: "#B91C1C", fontSize: 11, fontWeight: "900" },
  optionRow: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 8 },
  correct: { color: "#64748B", fontSize: 12, fontWeight: "900" },
  correctActive: { color: "#166534" },
  optionInput: { flex: 1 },
  addOption: { alignSelf: "flex-start", padding: 9 },
  addText: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  addQuestion: { borderWidth: 1, borderColor: "#0B6E99", borderStyle: "dashed", borderRadius: 10, padding: 13, alignItems: "center", marginTop: 13 },
  primaryButton: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 15, alignItems: "center", marginTop: 13 },
  primaryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
