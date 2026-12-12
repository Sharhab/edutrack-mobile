import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";
import { offlineRepository } from "@/database/offlineRepository";
import { useFocusEffect } from "expo-router";
import * as Network from "expo-network";

type ExamSummary = {
  _id: string;
  title: string;
  instructions?: string;
  durationMinutes: number;
  startsAt: string;
  endsAt: string;
  availability: "upcoming" | "available" | "in_progress" | "submitted";
  sessionId?: string | null;
  sessionName?: string;
  termId?: string | null;
  termName?: string;
  attemptId?: string | null;
  score?: number | null;
  totalMarks?: number | null;
};

type ExamQuestion = { _id: string; text: string; options: string[]; marks: number };
type ActiveExam = {
  attemptId: string;
  deadline: string;
  exam: { _id: string; title: string; instructions?: string; durationMinutes: number; questions: ExamQuestion[] };
  answers: Record<string, number>;
  updatedAt?: string;
  sessionName?: string;
  termName?: string;
};
type SchoolBranding = { schoolName?: string; logoUrl?: string; themeColor?: string; brandColors?: { primary?: string; secondary?: string; background?: string; surface?: string; text?: string; accent?: string } };

export function StudentExamsScreen() {
  const { user } = useAuth();
  const accountPartition = useMemo(() => ({ accountId: user?.id ?? "", schoolId: user?.schoolId }), [user?.id, user?.schoolId]);
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [branding, setBranding] = useState<SchoolBranding>({});
  const [now, setNow] = useState(0);
  const [active, setActive] = useState<ActiveExam | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [autoSaveStatus, setAutoSaveStatus] = useState<"idle" | "saving" | "saved" | "failed" | "offline">("idle");
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const answersRef = useRef<Record<string, number>>({});
  const savedAnswersRef = useRef<Record<string, number>>({});
  const pendingAnswersRef = useRef<Record<string, number> | null>(null);
  const saveWorkerRef = useRef<Promise<boolean> | null>(null);
  const localDraftQueue = useRef<Promise<void>>(Promise.resolve());
  const submitting = useRef(false);
  const submissionPreparing = useRef(false);

  const primaryColor = branding.brandColors?.primary || branding.themeColor || "#0B6E99";
  const backgroundColor = branding.brandColors?.background || "#F3F7FB";
  const surfaceColor = branding.brandColors?.surface || "#FFFFFF";
  const textColor = branding.brandColors?.text || "#142B3A";

  const loadBranding = useCallback(async () => {
    try {
      const token = await sessionStorage.getToken();
      if (!token) return;
      const result = await apiRequest<{ branding: SchoolBranding }>("/settings/school-profile/branding", { token });
      setBranding(result.branding || {});
    } catch {
      // Keep accessible fallback styling if branding cannot be loaded.
    }
  }, []);

  const loadExams = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<ExamSummary[]>("/cbt/exams/student", { token });
      setExams(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load examinations.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => {
    void loadExams();
    void loadBranding();
  }, [loadExams, loadBranding]));

  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);

  const remainingMs = active ? Math.max(0, Date.parse(active.deadline) - now) : 0;
  const remainingMinutes = Math.floor(remainingMs / 60000);
  const remainingSeconds = Math.floor((remainingMs % 60000) / 1000);
  const remainingHours = Math.floor(remainingMs / 3600000);
  const countdown = [remainingHours, Math.floor((remainingMs % 3600000) / 60000), Math.floor((remainingMs % 60000) / 1000)].map((part) => String(part).padStart(2, "0")).join(":");
  const questionCount = active?.exam.questions.length ?? 0;
  const answeredCount = active ? active.exam.questions.filter((question) => answers[question._id] !== undefined).length : 0;
  const currentQuestion = active?.exam.questions[currentQuestionIndex];

  // Persist the active attempt locally before relying on network autosave.
  // The account/school partition prevents another signed-in user from reading this draft.
  useEffect(() => {
    if (!active || !user?.id || submitting.current) return;
    const draftSnapshot = {
      answers,
      examId: active.exam._id,
      deadline: active.deadline,
    };
    // Serialize local writes too: slow SQLite writes must never let an older
    // answer snapshot land after a newer one.
    const persistPromise = localDraftQueue.current
      .catch(() => undefined)
      .then(() => offlineRepository.putCache(
        accountPartition,
        "cbt-answer-draft",
        active.attemptId,
        draftSnapshot,
        null,
      ));
    localDraftQueue.current = persistPromise;
    void persistPromise.catch(() => {
      setError("Your answers could not be saved on this device. Keep the app open and connected.");
    });
  }, [accountPartition, active, answers, user?.id]);

  const drainSaveQueue = useCallback(async (): Promise<boolean> => {
    if (!active || submitting.current) return false;
    if (saveWorkerRef.current) return saveWorkerRef.current;

    const worker = (async () => {
      let succeeded = true;
      setAutoSaveStatus("saving");
      try {
        while (pendingAnswersRef.current && !submitting.current) {
          const deadline = Date.parse(active.deadline);
          if (Number.isFinite(deadline) && Date.now() >= deadline) {
            succeeded = false;
            break;
          }
          const snapshot = { ...pendingAnswersRef.current };
          if (JSON.stringify(snapshot) === JSON.stringify(savedAnswersRef.current)) {
            pendingAnswersRef.current = null;
            break;
          }
          const token = await sessionStorage.getToken();
          if (!token) throw new Error("Please sign in again.");
          await apiRequest("/cbt/exams/attempts/" + encodeURIComponent(active.attemptId) + "/answers", {
            method: "PATCH", body: { answers: snapshot }, token,
          });
          savedAnswersRef.current = snapshot;
          if (pendingAnswersRef.current && JSON.stringify(pendingAnswersRef.current) === JSON.stringify(snapshot)) {
            pendingAnswersRef.current = null;
          }
        }
        if (pendingAnswersRef.current) {
          setAutoSaveStatus(online ? "failed" : "offline");
          return false;
        }
        setAutoSaveStatus("saved");
        setError("");
        return succeeded;
      } catch (caught) {
        setAutoSaveStatus("failed");
        setError(caught instanceof Error ? caught.message : "Answers could not be saved. They remain backed up on this device.");
        return false;
      }
    })();
    saveWorkerRef.current = worker;
    try {
      return await worker;
    } finally {
      saveWorkerRef.current = null;
    }
  }, [active, online]);

  const persistAnswers = useCallback(async (snapshot: Record<string, number>) => {
    if (!active || submitting.current) return false;
    const copy = { ...snapshot };
    answersRef.current = copy;
    pendingAnswersRef.current = copy;
    await localDraftQueue.current.catch(() => undefined);
    localDraftQueue.current = offlineRepository.putCache(
      accountPartition,
      "cbt-answer-draft",
      active.attemptId,
      { answers: copy, examId: active.exam._id, deadline: active.deadline },
      null,
    );
    await localDraftQueue.current;
    if (!online) {
      setAutoSaveStatus("offline");
      return false;
    }
    return drainSaveQueue();
  }, [active, accountPartition, drainSaveQueue, online]);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  // Debounced save, periodic server backup, and retry when connectivity returns.
  useEffect(() => {
    if (!active || submitting.current) return;
    if (JSON.stringify(answers) === JSON.stringify(savedAnswersRef.current) && !pendingAnswersRef.current) return;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(() => {
      void persistAnswers(answers);
    }, 800);
    return () => {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    };
  }, [active, answers, persistAnswers]);

  useEffect(() => {
    if (!active) return;
    const backup = setInterval(() => {
      if (JSON.stringify(answersRef.current) !== JSON.stringify(savedAnswersRef.current)) {
        void persistAnswers(answersRef.current);
      }
    }, 10000);
    return () => clearInterval(backup);
  }, [active, persistAnswers]);

  useEffect(() => {
    let mounted = true;
    void Network.getNetworkStateAsync().then((state) => {
      if (mounted) setOnline(Boolean(state.isConnected && state.isInternetReachable !== false));
    }).catch(() => undefined);
    const subscription = Network.addNetworkStateListener((state) => {
      const connected = Boolean(state.isConnected && state.isInternetReachable !== false);
      setOnline(connected);
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (online && active && pendingAnswersRef.current && !submitting.current) {
      void drainSaveQueue();
    }
  }, [online, active, drainSaveQueue]);

  async function startExam(examId: string) {
    setError("");
    setMessage("");
    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<ActiveExam>(`/cbt/exams/${encodeURIComponent(examId)}/start`, {
        method: "POST",
        token,
      });
      const localDraft = await offlineRepository.getCache<{
        answers: Record<string, number>;
        examId: string;
        deadline: string;
      }>(accountPartition, "cbt-answer-draft", result.attemptId, { allowStale: true }).catch(() => null);
      const questionById = new Map(result.exam.questions.map((question) => [question._id, question]));
      const validAnswers = (value: Record<string, number>) => Object.fromEntries(
        Object.entries(value || {}).filter(([questionId, optionIndex]) => {
          const question = questionById.get(questionId);
          return !!question && Number.isInteger(optionIndex) && optionIndex >= 0 && optionIndex < question.options.length;
        }),
      );
      const serverAnswers = validAnswers(result.answers ?? {});
      const localAnswers = validAnswers(localDraft?.value.answers ?? {});
      // Match web recovery: local backup can fill missing answers, but server
      // values always win for any question already saved by the backend.
      const restoredAnswers =
        localDraft?.value.examId === result.exam._id && localDraft.value.deadline === result.deadline
          ? { ...localAnswers, ...serverAnswers }
          : serverAnswers;
      const selectedExam = exams.find((exam) => exam._id === examId);
      setActive({ ...result, sessionName: selectedExam?.sessionName, termName: selectedExam?.termName });
      setCurrentQuestionIndex(0);
      answersRef.current = restoredAnswers;
      savedAnswersRef.current = serverAnswers;
      pendingAnswersRef.current = JSON.stringify(restoredAnswers) === JSON.stringify(serverAnswers) ? null : restoredAnswers;
      setAnswers(restoredAnswers);
      setAutoSaveStatus(pendingAnswersRef.current ? "failed" : "saved");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to start this examination.");
      await loadExams();
    } finally {
      setSaving(false);
    }
  }

  async function saveAnswers() {
    if (!active) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const saved = await persistAnswers(answersRef.current);
      if (!saved) throw new Error(online ? "Some answers are not saved yet. Please retry." : "You are offline. Answers are backed up on this device and will sync when you reconnect.");
      setMessage("Your answers have been saved to the school server.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Answers could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function submitExam() {
    if (!active || submitting.current || submissionPreparing.current) return;
    submissionPreparing.current = true;
    if (autoSaveTimer.current) {
      clearTimeout(autoSaveTimer.current);
      autoSaveTimer.current = null;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      // Wait for a pending debounced save so it cannot overwrite the final answer snapshot.
      if (!online) throw new Error("Reconnect to the internet before submitting your examination.");
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      // Preserve a local recovery copy. Before the deadline, the latest
      // snapshot must be confirmed saved by the server before submission.
      await localDraftQueue.current;
      await offlineRepository.putCache(
        accountPartition,
        "cbt-answer-draft",
        active.attemptId,
        { answers, examId: active.exam._id, deadline: active.deadline },
        null,
      );
      const deadlinePassed = Date.now() >= Date.parse(active.deadline);
      if (!deadlinePassed) {
        const saved = await persistAnswers(answersRef.current);
        if (!saved) throw new Error("Some answers are not saved. Check your connection and retry submission.");
      }
      submitting.current = true;
      const result = await apiRequest<{ score: number; totalMarks: number }>(
        `/cbt/exams/attempts/${encodeURIComponent(active.attemptId)}/submit`,
        { method: "POST", token },
      );
      setMessage(`Exam submitted. Score: ${result.score} / ${result.totalMarks}.`);
      await offlineRepository.deleteCache(
        accountPartition,
        "cbt-answer-draft",
        active.attemptId,
      ).catch(() => undefined);
      setActive(null);
      setAnswers({});
      answersRef.current = {};
      savedAnswersRef.current = {};
      pendingAnswersRef.current = null;
      await loadExams();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Exam submission failed. Reconnect and try again.");
    } finally {
      submitting.current = false;
      submissionPreparing.current = false;
      setSaving(false);
    }
  }

  useEffect(() => {
    if (active && remainingMs <= 0 && !submitting.current && !saving) {
      void submitExam();
    }
  }, [active, remainingMs, saving]);

  function confirmSubmit() {
    if (!active || saving || submitting.current) return;
    const unanswered = active.exam.questions.filter((question) => answers[question._id] === undefined).length;
    Alert.alert(
      "Submit examination?",
      unanswered > 0
        ? "You have " + unanswered + " unanswered question(s). They will receive no marks. You cannot change answers after submission."
        : "Are you sure you want to submit? You cannot change your answers afterward.",
      [
        { text: "Continue exam", style: "cancel" },
        { text: "Submit", style: "destructive", onPress: () => void submitExam() },
      ],
    );
  }

  if (active) {
    return (
      <ScrollView style={[styles.screen, { backgroundColor }]} contentContainerStyle={styles.content}>
        <View style={styles.brandHeader}>
          {branding.logoUrl ? <Image source={{ uri: branding.logoUrl }} style={styles.logo} resizeMode="contain" /> : null}
          <View style={{ flex: 1 }}><Text style={[styles.brand, { color: primaryColor }]}>{branding.schoolName || "School CBT"}</Text><Text style={styles.subtitle}>{active.sessionName || "Academic session"}{active.termName ? " · " + active.termName : ""}</Text></View>
        </View>
        <Text style={[styles.title, { color: textColor }]}>{active.exam.title}</Text>
        <Text style={styles.subtitle}>Deadline: {new Date(active.deadline).toLocaleString()}</Text>
        <Text style={[styles.timer, { color: remainingMs < 5 * 60000 ? "#B91C1C" : primaryColor }]}>Time remaining: {countdown}</Text>
        <Text style={styles.autoSave}>
          {!online || autoSaveStatus === "offline" ? "Offline · answers backed up on this device; waiting to sync" : autoSaveStatus === "saving" ? "Saving your answers…" : autoSaveStatus === "saved" ? "All answers saved" : autoSaveStatus === "failed" ? "Some answers are not saved · retrying when connected" : "Answers will save automatically"}
        </Text>
        {!!active.exam.instructions && <Text style={styles.instructions}>{active.exam.instructions}</Text>}
        {!!error && <Text style={styles.error}>{error}</Text>}
        {!!message && <Text style={styles.success}>{message}</Text>}
        <View style={[styles.progressCard, { backgroundColor: surfaceColor }]}>
          <View style={styles.progressHeader}>
            <Text style={styles.progressLabel}>Question progress</Text>
            <Text style={styles.progressCount}>{answeredCount} of {questionCount} answered</Text>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: (questionCount ? (answeredCount / questionCount) * 100 : 0) + "%", backgroundColor: primaryColor }]} />
          </View>
          <View style={styles.questionPicker}>
            {active.exam.questions.map((question, index) => {
              const isAnswered = answers[question._id] !== undefined;
              const isCurrent = index === currentQuestionIndex;
              return (
                <Pressable
                  key={question._id}
                  accessibilityRole="button"
                  accessibilityLabel={"Question " + (index + 1) + (isAnswered ? ", answered" : ", unanswered")}
                  onPress={() => setCurrentQuestionIndex(index)}
                  style={[
                    styles.questionPickerItem,
                    isAnswered && styles.questionPickerAnswered,
                    isCurrent && { borderColor: primaryColor, backgroundColor: primaryColor },
                  ]}
                >
                  <Text style={[
                    styles.questionPickerText,
                    isAnswered && styles.questionPickerAnsweredText,
                    isCurrent && styles.questionPickerCurrentText,
                  ]}>{index + 1}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        {currentQuestion ? (
          <View style={[styles.questionCard, { backgroundColor: surfaceColor }]}>
            <Text style={styles.questionNumber}>Question {currentQuestionIndex + 1} of {questionCount} · {currentQuestion.marks} mark(s)</Text>
            <Text style={styles.questionText}>{currentQuestion.text}</Text>
            {currentQuestion.options.map((option, optionIndex) => {
              const selected = answers[currentQuestion._id] === optionIndex;
              return (
                <Pressable
                  key={currentQuestion._id + "-" + optionIndex}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => { if (!submitting.current) setAnswers((current) => ({ ...current, [currentQuestion._id]: optionIndex })); }}
                  style={[styles.option, selected && styles.optionSelected]}
                >
                  <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]}>
                    {String.fromCharCode(65 + optionIndex)}. {option}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <View style={styles.questionNavigation}>
          <Pressable
            disabled={currentQuestionIndex === 0}
            onPress={() => setCurrentQuestionIndex((index) => Math.max(0, index - 1))}
            style={[styles.navButton, currentQuestionIndex === 0 && styles.navButtonDisabled]}
          >
            <Text style={styles.navButtonText}>Previous</Text>
          </Pressable>
          <Pressable
            disabled={currentQuestionIndex >= questionCount - 1}
            onPress={() => setCurrentQuestionIndex((index) => Math.min(questionCount - 1, index + 1))}
            style={[styles.navButton, styles.navButtonPrimary, { backgroundColor: primaryColor }, currentQuestionIndex >= questionCount - 1 && styles.navButtonDisabled]}
          >
            <Text style={styles.navButtonPrimaryText}>Next question</Text>
          </Pressable>
        </View>
        <Text style={styles.warning}>Your answer selections are saved on this device and will be restored if you reopen the attempt. You must reconnect to save answers to the school server and submit the examination.</Text>
        <Pressable disabled={saving} onPress={() => void saveAnswers()} style={[styles.secondaryButton, saving && styles.disabled]}>
          <Text style={styles.secondaryText}>{saving ? "Saving…" : "Save answers"}</Text>
        </Pressable>
        <Pressable disabled={saving} onPress={confirmSubmit} style={[styles.submitButton, saving && styles.disabled, { backgroundColor: primaryColor }]}>
          <Text style={styles.submitText}>Submit examination</Text>
        </Pressable>
        <Pressable disabled={saving} onPress={() => setActive(null)} style={styles.backButton}>
          <Text style={styles.backText}>Return to exam list</Text>
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.brandHeader}>
        {branding.logoUrl ? <Image source={{ uri: branding.logoUrl }} style={styles.logo} resizeMode="contain" /> : null}
        <View style={{ flex: 1 }}><Text style={[styles.brand, { color: primaryColor }]}>{branding.schoolName || "My School"}</Text><Text style={styles.subtitle}>Student examination portal</Text></View>
      </View>
      <Text style={[styles.title, { color: textColor }]}>My CBT exams</Text>
      <Text style={styles.subtitle}>Published examinations assigned to your class.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : exams.length ? exams.map((exam) => (
        <View key={exam._id} style={[styles.examCard, { backgroundColor: surfaceColor }]}>
          <Text style={styles.examTitle}>{exam.title}</Text>
          <Text style={styles.examMeta}>{exam.durationMinutes} minutes · Opens {new Date(exam.startsAt).toLocaleString()}</Text>
          <Text style={styles.examMeta}>{[exam.sessionName, exam.termName].filter(Boolean).join(" · ") || "Academic period not specified"}</Text>
          <View style={styles.examBottom}>
            <Text style={styles.availability}>{exam.availability.replace("_", " ")}</Text>
            {exam.availability === "submitted" ? (
              <Text style={styles.result}>{exam.score ?? "—"} / {exam.totalMarks ?? "—"}</Text>
            ) : exam.availability === "available" || exam.availability === "in_progress" ? (
              <Pressable disabled={saving} onPress={() => void startExam(exam._id)} style={[styles.startButton, { backgroundColor: primaryColor }]}>
                <Text style={styles.startText}>{exam.availability === "in_progress" ? "Resume" : "Start exam"}</Text>
              </Pressable>
            ) : <Text style={styles.locked}>Not open yet</Text>}
          </View>
        </View>
      )) : <View style={styles.empty}><Text style={styles.examTitle}>No examinations available</Text><Text style={styles.subtitle}>Your school exams will appear here when published.</Text></View>}
      <Pressable onPress={() => void loadExams()} style={styles.refresh}><Text style={styles.refreshText}>Refresh exams</Text></Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  brandHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8 },
  logo: { width: 52, height: 52 },
  timer: { fontSize: 18, fontWeight: "900", marginTop: 12 },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 26, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  examCard: { backgroundColor: "#FFFFFF", borderRadius: 14, borderWidth: 1, borderColor: "#E2EAF0", padding: 16, marginTop: 13 },
  examTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900" },
  examMeta: { color: "#64748B", fontSize: 11, marginTop: 7 },
  examBottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 15 },
  availability: { color: "#0B6E99", textTransform: "capitalize", fontSize: 11, fontWeight: "800" },
  result: { color: "#166534", fontSize: 14, fontWeight: "900" },
  locked: { color: "#94A3B8", fontSize: 11 },
  startButton: { backgroundColor: "#0B6E99", borderRadius: 9, paddingHorizontal: 14, paddingVertical: 9 },
  startText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  empty: { backgroundColor: "#FFFFFF", padding: 20, borderRadius: 13, marginTop: 22 },
  refresh: { alignSelf: "center", padding: 13, marginTop: 18 },
  refreshText: { color: "#0B6E99", fontWeight: "800" },
  instructions: { color: "#475569", backgroundColor: "#FFFFFF", borderRadius: 12, padding: 14, marginTop: 14, lineHeight: 20 },
  questionCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 14, padding: 16, marginTop: 14 },
  progressCard: { borderRadius: 14, borderWidth: 1, borderColor: "#E2EAF0", padding: 14, marginTop: 16 },
  progressHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  progressLabel: { color: "#334155", fontSize: 12, fontWeight: "900" },
  progressCount: { color: "#64748B", fontSize: 11, fontWeight: "700" },
  progressTrack: { height: 7, backgroundColor: "#E2EAF0", borderRadius: 8, overflow: "hidden", marginTop: 10 },
  progressFill: { height: 7, borderRadius: 8 },
  questionPicker: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 13 },
  questionPickerItem: { width: 36, height: 36, borderRadius: 9, borderWidth: 1, borderColor: "#CBD5E1", alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
  questionPickerAnswered: { backgroundColor: "#DCFCE7", borderColor: "#86EFAC" },
  questionPickerText: { color: "#475569", fontSize: 12, fontWeight: "800" },
  questionPickerAnsweredText: { color: "#166534" },
  questionPickerCurrentText: { color: "#FFFFFF" },
  questionNavigation: { flexDirection: "row", gap: 10, marginTop: 12 },
  navButton: { flex: 1, borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 13, alignItems: "center" },
  navButtonPrimary: { borderColor: "transparent" },
  navButtonDisabled: { opacity: 0.35 },
  navButtonText: { color: "#334155", fontWeight: "800", fontSize: 12 },
  navButtonPrimaryText: { color: "#FFFFFF", fontWeight: "900", fontSize: 12 },
  questionNumber: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  questionText: { color: "#1E293B", fontSize: 15, lineHeight: 23, fontWeight: "700", marginTop: 10, marginBottom: 8 },
  option: { borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 10, padding: 12, marginTop: 8 },
  optionSelected: { backgroundColor: "#E4F4FA", borderColor: "#0B6E99" },
  optionLabel: { color: "#475569", fontSize: 13, lineHeight: 19 },
  optionLabelSelected: { color: "#075985", fontWeight: "800" },
  autoSave: { color: "#0B6E99", fontSize: 11, fontWeight: "800", marginTop: 9 },
  warning: { color: "#92400E", backgroundColor: "#FFF2D8", padding: 12, borderRadius: 10, marginTop: 18, fontSize: 12, lineHeight: 18 },
  secondaryButton: { borderWidth: 1, borderColor: "#0B6E99", borderRadius: 11, padding: 15, alignItems: "center", marginTop: 15 },
  secondaryText: { color: "#0B6E99", fontWeight: "900" },
  submitButton: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 10 },
  submitText: { color: "#FFFFFF", fontWeight: "900" },
  backButton: { padding: 15, alignItems: "center" },
  backText: { color: "#64748B", fontWeight: "700" },
  disabled: { opacity: 0.55 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", padding: 10, borderRadius: 9, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", padding: 10, borderRadius: 9, marginTop: 14, fontSize: 12 },
});
