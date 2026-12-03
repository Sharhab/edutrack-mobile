import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type ReviewData = {
  exam: { title: string };
  student: { name: string; admissionNumber: string };
  attempt: { score: number; totalMarks: number; percentage: number; submittedAt?: string };
  summary: { totalQuestions: number; correctCount: number; wrongCount: number; unansweredCount: number };
  questions: Array<{
    questionId: string; questionNumber: number; questionText: string;
    options: Array<{ index: number; text: string; isCorrect: boolean; isSelected: boolean }>;
    selectedAnswer: string | null; correctAnswer: string;
    isCorrect: boolean; marks: number; marksAwarded: number;
  }>;
};

export function ExamAttemptReviewScreen() {
  const params = useLocalSearchParams<{ examId?: string; attemptId?: string }>();
  const examId = String(params.examId ?? "");
  const attemptId = String(params.attemptId ?? "");
  const [data, setData] = useState<ReviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const token = await sessionStorage.getToken();
        if (!token) throw new Error("Please sign in again.");
        setData(await apiRequest<ReviewData>(`/cbt/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}/review`, { token }));
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load submitted answers."); }
      finally { setLoading(false); }
    })();
  }, [examId, attemptId]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack CBT</Text>
      <Text style={styles.title}>Attempt review</Text>
      <Text style={styles.subtitle}>{data?.exam.title ?? "Submitted examination"}</Text>
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : error ? <Text style={styles.error}>{error}</Text> : data && (
        <>
          <View style={styles.summary}>
            <Text style={styles.student}>{data.student.name}</Text>
            <Text style={styles.meta}>Admission number: {data.student.admissionNumber}</Text>
            <Text style={styles.score}>{data.attempt.score} / {data.attempt.totalMarks} ({data.attempt.percentage}%)</Text>
            <Text style={styles.meta}>Correct: {data.summary.correctCount} · Wrong: {data.summary.wrongCount} · Unanswered: {data.summary.unansweredCount}</Text>
          </View>
          {data.questions.map((question) => (
            <View key={question.questionId} style={styles.card}>
              <View style={styles.questionHeader}>
                <Text style={styles.questionNumber}>Question {question.questionNumber}</Text>
                <Text style={[styles.mark, question.isCorrect ? styles.good : styles.bad]}>{question.marksAwarded} / {question.marks} marks</Text>
              </View>
              <Text style={styles.questionText}>{question.questionText}</Text>
              {question.options.map((option) => (
                <View key={option.index} style={[styles.option, option.isCorrect && styles.correctOption, option.isSelected && !option.isCorrect && styles.wrongOption]}>
                  <Text style={styles.optionText}>{String.fromCharCode(65 + option.index)}. {option.text}</Text>
                  {option.isCorrect && <Text style={styles.optionTag}>Correct answer</Text>}
                  {option.isSelected && <Text style={styles.optionTag}>{option.isCorrect ? "Student selected" : "Student answer"}</Text>}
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
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  summary: { backgroundColor: "#FFFFFF", borderRadius: 13, borderWidth: 1, borderColor: "#E2EAF0", padding: 15, marginTop: 18 },
  student: { color: "#1E293B", fontSize: 15, fontWeight: "900" },
  meta: { color: "#64748B", fontSize: 11, marginTop: 6 },
  score: { color: "#0B6E99", fontSize: 21, fontWeight: "900", marginTop: 12 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 13, borderWidth: 1, borderColor: "#E2EAF0", padding: 15, marginTop: 12 },
  questionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  questionNumber: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  mark: { fontSize: 11, fontWeight: "900" },
  good: { color: "#166534" },
  bad: { color: "#B91C1C" },
  questionText: { color: "#1E293B", fontSize: 14, lineHeight: 21, fontWeight: "700", marginTop: 10 },
  option: { borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, padding: 11, marginTop: 8 },
  correctOption: { backgroundColor: "#DCFCE7", borderColor: "#86EFAC" },
  wrongOption: { backgroundColor: "#FEE2E2", borderColor: "#FCA5A5" },
  optionText: { color: "#334155", fontSize: 12, lineHeight: 18 },
  optionTag: { color: "#166534", fontSize: 9, fontWeight: "900", marginTop: 4 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", padding: 10, borderRadius: 9, marginTop: 14 },
});
