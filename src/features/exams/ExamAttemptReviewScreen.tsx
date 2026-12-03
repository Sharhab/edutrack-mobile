import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type ReviewData = {
  exam: { title: string; class?: { name?: string }; subject?: { name?: string } };
  student: { name: string; admissionNumber: string };
  attempt: { status: string; startedAt?: string; submittedAt?: string; score: number; totalMarks: number; percentage: number; isManuallyAdjusted?: boolean; scoreAdjustments?: Array<{ previousScore: number; adjustedScore: number; reason: string; adjustedBy: string; adjustedAt: string }> };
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

export function ExamAttemptReviewScreen() {
  const { id, attemptId } = useLocalSearchParams<{ id: string; attemptId: string }>();
  const { user } = useAuth();
  const [data, setData] = useState<ReviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [adjustedScore, setAdjustedScore] = useState("");
  const [adjustmentReason, setAdjustmentReason] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!user?.id || !id || !attemptId) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<ReviewData>(`/cbt/exams/${encodeURIComponent(id)}/attempts/${encodeURIComponent(attemptId)}/review`, { token });
      setData(result);
      setAdjustedScore(String(result.attempt.score));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load answer review.");
    } finally {
      setLoading(false);
    }
  }, [user?.id, id, attemptId]);

  useEffect(() => { void load(); }, [load]);

  async function saveScoreAdjustment() {
    if (!data || !id || !attemptId) return;
    const score = Number(adjustedScore);
    if (!Number.isFinite(score) || score < 0 || score > data.attempt.totalMarks) {
      setError(`Enter a score between 0 and ${data.attempt.totalMarks}.`);
      return;
    }
    if (adjustmentReason.trim().length < 10) {
      setError("Provide a reason of at least 10 characters for the audit record.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(`/cbt/exams/${encodeURIComponent(id)}/attempts/${encodeURIComponent(attemptId)}/score`, {
        method: "PATCH",
        token,
        body: { score, reason: adjustmentReason.trim() },
      });
      setMessage("Score adjusted and recorded in the audit history. Synchronize CBT results again if this score has already been transferred to the result sheet.");
      setAdjustmentReason("");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to adjust the exam score.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <View style={styles.center}><ActivityIndicator color="#0B6E99" size="large" /></View>;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Attempt review</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {data && (
        <>
          <View style={styles.header}>
            <Text style={styles.exam}>{data.exam.title}</Text>
            <Text style={styles.student}>{data.student.name} · {data.student.admissionNumber}</Text>
            <Text style={styles.score}>{data.attempt.score} / {data.attempt.totalMarks} · {data.attempt.percentage}%</Text>
          </View>
          <View style={styles.summary}>
            <Text style={styles.summaryText}>Correct: {data.summary.correctCount}</Text>
            <Text style={styles.summaryText}>Wrong: {data.summary.wrongCount}</Text>
            <Text style={styles.summaryText}>Unanswered: {data.summary.unansweredCount}</Text>
          </View>
          {!!message && <Text style={styles.success}>{message}</Text>}
          <View style={styles.adjustmentCard}>
            <Text style={styles.adjustmentTitle}>Manual score adjustment</Text>
            <Text style={styles.adjustmentHelp}>Use only after reviewing the attempt. A reason is required and every change is recorded with the administrator and timestamp.</Text>
            <Text style={styles.fieldLabel}>Adjusted score (maximum {data.attempt.totalMarks})</Text>
            <TextInput value={adjustedScore} onChangeText={setAdjustedScore} keyboardType="decimal-pad" style={styles.input} />
            <Text style={styles.fieldLabel}>Reason for adjustment</Text>
            <TextInput value={adjustmentReason} onChangeText={setAdjustmentReason} style={[styles.input, styles.reasonInput]} multiline maxLength={1000} placeholder="Explain the verified marking correction (minimum 10 characters)" textAlignVertical="top" />
            <Pressable disabled={saving} onPress={() => void saveScoreAdjustment()} style={[styles.adjustButton, saving && styles.disabled]}>
              {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.adjustButtonText}>Save score adjustment</Text>}
            </Pressable>
            {!!data.attempt.scoreAdjustments?.length && (
              <View style={styles.audit}>
                <Text style={styles.auditTitle}>Adjustment history</Text>
                {data.attempt.scoreAdjustments.map((item, index) => (
                  <View key={`${item.adjustedAt}-${index}`} style={styles.auditItem}>
                    <Text style={styles.auditScore}>{item.previousScore} → {item.adjustedScore}</Text>
                    <Text style={styles.auditReason}>{item.reason}</Text>
                    <Text style={styles.auditDate}>{new Date(item.adjustedAt).toLocaleString()}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
          {data.questions.map((question) => (
            <View key={question.questionId} style={styles.card}>
              <Text style={styles.questionTitle}>Question {question.questionNumber} · {question.marksAwarded}/{question.marks} marks</Text>
              <Text style={styles.questionText}>{question.questionText}</Text>
              {question.options.map((option) => (
                <View key={option.index} style={[styles.option, option.isCorrect && styles.correct, option.isSelected && !option.isCorrect && styles.incorrect]}>
                  <Text style={styles.optionText}>{String.fromCharCode(65 + option.index)}. {option.text}</Text>
                  {option.isCorrect && <Text style={styles.optionStatus}>Correct answer</Text>}
                  {option.isSelected && <Text style={styles.optionStatus}>Student's answer</Text>}
                </View>
              ))}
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
  summary: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  summaryText: { color: "#475569", backgroundColor: "#FFFFFF", borderRadius: 8, padding: 9, fontSize: 10, fontWeight: "800" },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 11 },
  questionTitle: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  questionText: { color: "#1E293B", fontSize: 13, lineHeight: 19, marginTop: 9 },
  option: { borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 8, padding: 10, marginTop: 7 },
  correct: { backgroundColor: "#DCFCE7", borderColor: "#86EFAC" },
  incorrect: { backgroundColor: "#FEE2E2", borderColor: "#FCA5A5" },
  optionText: { color: "#334155", fontSize: 11 },
  optionStatus: { color: "#166534", fontSize: 9, fontWeight: "900", marginTop: 4 },
  adjustmentCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 12, padding: 14, marginTop: 14 },
  adjustmentTitle: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  adjustmentHelp: { color: "#64748B", fontSize: 11, lineHeight: 17, marginTop: 5 },
  fieldLabel: { color: "#334155", fontSize: 11, fontWeight: "800", marginTop: 12, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 12 },
  reasonInput: { minHeight: 75 },
  adjustButton: { backgroundColor: "#0B6E99", borderRadius: 9, padding: 13, alignItems: "center", marginTop: 12 },
  adjustButtonText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  audit: { borderTopWidth: 1, borderTopColor: "#E2E8F0", marginTop: 14, paddingTop: 12 },
  auditTitle: { color: "#1E293B", fontSize: 12, fontWeight: "900" },
  auditItem: { backgroundColor: "#F8FAFC", borderRadius: 8, padding: 10, marginTop: 8 },
  auditScore: { color: "#0B6E99", fontSize: 12, fontWeight: "900" },
  auditReason: { color: "#475569", fontSize: 11, marginTop: 4, lineHeight: 16 },
  auditDate: { color: "#94A3B8", fontSize: 9, marginTop: 5 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
