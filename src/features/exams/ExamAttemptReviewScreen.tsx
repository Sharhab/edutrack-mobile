import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type ReviewData = {
  exam: { title: string; class?: { name?: string }; subject?: { name?: string } };
  student: { name: string; admissionNumber: string };
  attempt: { status: string; startedAt?: string; submittedAt?: string; score: number; totalMarks: number; percentage: number; isManuallyAdjusted?: boolean; scoreAdjustments?: Array<{ previousScore: number; adjustedScore: number; reason: string; adjustedAt: string; adjustedBy?: string }> };
  summary: { totalQuestions: number; correctCount: number; wrongCount: number; unansweredCount: number };
  questions: Array<{
    questionId: string;
    questionNumber: number;
    questionText: string;
    options: Array<{ index: number; text: string; isCorrect: boolean; isSelected: boolean }>;
    selectedAnswer: string | null;
    correctAnswer: string;
    isCorrect: boolean;
    marks: number;
    marksAwarded: number;
  }>;
};

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

export function ExamAttemptReviewScreen() {
  const { id, attemptId } = useLocalSearchParams<{ id: string; attemptId: string }>();
  const { user } = useAuth();
  const [data, setData] = useState<ReviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [scoreDraft, setScoreDraft] = useState("");
  const [adjustmentReason, setAdjustmentReason] = useState("");
  const [savingAdjustment, setSavingAdjustment] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!user?.id || !id || !attemptId) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<ReviewData>(`/cbt/exams/${encodeURIComponent(id)}/attempts/${encodeURIComponent(attemptId)}/review`, { token });
      setData(result);
      setScoreDraft(String(result.attempt.score));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load answer review.");
    } finally {
      setLoading(false);
    }
  }, [user?.id, id, attemptId]);

  useEffect(() => { void load(); }, [load]);


  function confirmAdjustScore() {
    Alert.alert(
      "Save score adjustment?",
      "This changes the submitted CBT score and records the reason in the audit history. Published or locked linked results cannot be adjusted.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Confirm adjustment", style: "destructive", onPress: () => { void adjustScore(); } },
      ],
    );
  }

  async function adjustScore() {
    if (!data) return;
    const score = Number(scoreDraft);
    if (!Number.isFinite(score) || score < 0 || score > data.attempt.totalMarks) {
      setError(`Enter a score between 0 and ${data.attempt.totalMarks}.`);
      return;
    }
    if (adjustmentReason.trim().length < 10 || adjustmentReason.trim().length > 1000) {
      setError("Enter an adjustment reason between 10 and 1000 characters.");
      return;
    }
    setSavingAdjustment(true); setError(""); setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(`/cbt/exams/${encodeURIComponent(id)}/attempts/${encodeURIComponent(attemptId)}/score`, {
        method: "PATCH", token,
        body: { score, reason: adjustmentReason.trim() },
      });
      setAdjustmentReason("");
      setMessage("Score adjusted and added to the audit history. Synchronize exam results after reviewing the change.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to adjust exam score.");
    } finally {
      setSavingAdjustment(false);
    }
  }



  if (loading) return <View style={styles.center}><ActivityIndicator color="#0B6E99" size="large" /></View>;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Attempt review</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {data && (
        <>
          <View style={styles.header}>
            <Text style={styles.exam}>{data.exam.title}</Text>
            <Text style={styles.student}>{data.student.name} · {data.student.admissionNumber}</Text>
            <Text style={styles.context}>{data.exam.class?.name ? `Class: ${data.exam.class.name}` : ""}{data.exam.subject?.name ? `  ·  Subject: ${data.exam.subject.name}` : ""}</Text>
            <Text style={styles.context}>Started: {formatDate(data.attempt.startedAt)}</Text>
            <Text style={styles.context}>Submitted: {formatDate(data.attempt.submittedAt)}</Text>
            <Text style={styles.score}>{data.attempt.score} / {data.attempt.totalMarks} · {data.attempt.percentage}%</Text>
            {data.attempt.isManuallyAdjusted && <Text style={styles.adjusted}>Manually adjusted score</Text>}
          </View>
          <View style={styles.summary}>
            <Text style={styles.summaryText}>Correct: {data.summary.correctCount}</Text>
            <Text style={styles.summaryText}>Wrong: {data.summary.wrongCount}</Text>
            <Text style={styles.summaryText}>Unanswered: {data.summary.unansweredCount}</Text>
            <Text style={styles.summaryText}>Questions: {data.summary.totalQuestions}</Text>
          </View>

          <View style={styles.adjustmentCard}>
            <Text style={styles.adjustmentTitle}>Manual score adjustment</Text>
            <Text style={styles.adjustmentHint}>Only adjust a submitted attempt after verifying the answer review. The server records the previous score, new score, reason, administrator and timestamp.</Text>
            <Text style={styles.label}>New total score (maximum {data.attempt.totalMarks})</Text>
            <TextInput value={scoreDraft} onChangeText={setScoreDraft} style={styles.input} keyboardType="decimal-pad" />
            <Text style={styles.label}>Reason for adjustment (10–1000 characters)</Text>
            <TextInput value={adjustmentReason} onChangeText={setAdjustmentReason} style={[styles.input, styles.reasonInput]} multiline placeholder="Explain the verified marking discrepancy…" />
            <Pressable disabled={savingAdjustment} onPress={confirmAdjustScore} style={[styles.adjustButton, savingAdjustment && styles.disabled]}>
              {savingAdjustment ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.adjustButtonText}>Save audited score adjustment</Text>}
            </Pressable>
            {!!data.attempt.scoreAdjustments?.length && (
              <>
                <Text style={styles.adjustmentTitle}>Adjustment history</Text>
                {data.attempt.scoreAdjustments.map((item, index) => (
                  <View key={`${item.adjustedAt}-${index}`} style={styles.historyItem}>
                    <Text style={styles.historyScore}>{item.previousScore} → {item.adjustedScore}</Text>
                    <Text style={styles.historyReason}>{item.reason}</Text>
                    <Text style={styles.historyDate}>{new Date(item.adjustedAt).toLocaleString()}</Text>
                  </View>
                ))}
              </>
            )}
          </View>
          {data.questions.map((question) => (
            <View key={question.questionId} style={styles.card}>
              <Text style={styles.questionTitle}>Question {question.questionNumber} · {question.marksAwarded}/{question.marks} marks</Text>
              <Text style={styles.questionText}>{question.questionText}</Text>
              <Text style={question.selectedAnswer === null ? styles.unanswered : question.isCorrect ? styles.correctLabel : styles.incorrectLabel}>{question.selectedAnswer === null ? "Unanswered" : question.isCorrect ? "Correct answer selected" : "Incorrect answer selected"}</Text>
              {question.options.map((option) => (
                <View key={option.index} style={[styles.option, option.isCorrect && styles.correct, option.isSelected && !option.isCorrect && styles.incorrect]}>
                  <Text style={styles.optionText}>{String.fromCharCode(65 + option.index)}. {option.text}</Text>
                  {option.isCorrect && <Text style={styles.optionStatus}>Correct answer</Text>}
                  {option.isSelected && <Text style={styles.optionStatus}>Student&apos;s answer</Text>}
                </View>
              ))}
              <View style={styles.answerSummary}>
                <View style={styles.answerBox}>
                  <Text style={styles.answerLabel}>Student answer</Text>
                  <Text style={styles.answerValue}>{question.selectedAnswer ?? "Not answered"}</Text>
                </View>
                <View style={styles.answerBox}>
                  <Text style={styles.answerLabel}>Correct answer</Text>
                  <Text style={styles.answerValue}>{question.correctAnswer}</Text>
                </View>
              </View>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB" },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  header: { backgroundColor: "#0B6E99", borderRadius: 13, padding: 15, marginTop: 18 },
  exam: { color: "#FFFFFF", fontSize: 15, fontWeight: "900" },
  student: { color: "#E0F2F8", fontSize: 11, marginTop: 7 },
  score: { color: "#FFFFFF", fontSize: 19, fontWeight: "900", marginTop: 9 },
  context: { color: "#D7EEF6", fontSize: 10, marginTop: 6 },
  summary: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  summaryText: { color: "#475569", backgroundColor: "#FFFFFF", borderRadius: 8, padding: 9, fontSize: 10, fontWeight: "800" },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 11 },
  questionTitle: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  questionText: { color: "#1E293B", fontSize: 13, lineHeight: 19, marginTop: 9 },
  correctLabel: { color: "#166534", fontSize: 10, fontWeight: "900", marginTop: 8 },
  incorrectLabel: { color: "#B91C1C", fontSize: 10, fontWeight: "900", marginTop: 8 },
  unanswered: { color: "#92400E", fontSize: 10, fontWeight: "900", marginTop: 8 },
  answerSummary: { flexDirection: "row", gap: 8, marginTop: 12 },
  answerBox: { flex: 1, backgroundColor: "#F8FAFC", borderRadius: 8, padding: 9 },
  answerLabel: { color: "#64748B", fontSize: 9, fontWeight: "800" },
  answerValue: { color: "#1E293B", fontSize: 10, fontWeight: "700", marginTop: 5 },
  option: { borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 8, padding: 10, marginTop: 7 },
  correct: { backgroundColor: "#DCFCE7", borderColor: "#86EFAC" },
  incorrect: { backgroundColor: "#FEE2E2", borderColor: "#FCA5A5" },
  optionText: { color: "#334155", fontSize: 11 },
  optionStatus: { color: "#166534", fontSize: 9, fontWeight: "900", marginTop: 4 },
  adjusted: { color: "#166534", fontSize: 10, fontWeight: "900", marginTop: 6 },
  adjustmentCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 13, padding: 15, marginTop: 14 },
  adjustmentTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900", marginTop: 8 },
  adjustmentHint: { color: "#64748B", fontSize: 10, lineHeight: 16, marginTop: 6 },
  label: { color: "#334155", fontSize: 11, fontWeight: "800", marginTop: 13, marginBottom: 6 },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 12 },
  reasonInput: { minHeight: 70, textAlignVertical: "top" },
  adjustButton: { backgroundColor: "#0B6E99", borderRadius: 9, padding: 13, alignItems: "center", marginTop: 14 },
  adjustButtonText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  historyItem: { borderTopWidth: 1, borderTopColor: "#E2E8F0", paddingVertical: 9, marginTop: 8 },
  historyScore: { color: "#0B6E99", fontSize: 12, fontWeight: "900" },
  historyReason: { color: "#475569", fontSize: 11, marginTop: 4 },
  historyDate: { color: "#94A3B8", fontSize: 9, marginTop: 4 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", padding: 10, borderRadius: 9, marginTop: 14, fontSize: 12 },
  disabled: { opacity: 0.55 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
