import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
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

type Item = { _id: string; name: string; isCurrent?: boolean; sessionId?: string };
type Child = { _id: string; firstName?: string; lastName?: string; admissionNumber?: string };
type SubjectResult = {
  subjectName: string;
  subjectCode?: string;
  ca1?: number | null;
  ca2?: number | null;
  assignment?: number | null;
  exam?: number | null;
  total?: number | null;
  grade?: string;
  remark?: string;
};
type ReportCard = {
  student: { firstName: string; lastName: string; admissionNumber: string; gender?: string; className?: string; classLevel?: string };
  session: { name: string };
  term: { name: string; nextTermResumptionDate?: string | null };
  results: SubjectResult[];
  summary: {
    subjectsCount: number;
    totalScore: number;
    averageScore: number | null;
    position?: number | null;
    positionLabel?: string;
    classAverage?: number | null;
    highestInClass?: number | null;
    lowestInClass?: number | null;
  };
  attendance?: { total?: number; present?: number; absent?: number; late?: number; percentage?: number };
  comments?: Record<string, unknown>;
};

type Props = { role: "student" | "parent" };

function score(value: number | null | undefined) {
  return value === null || value === undefined ? "—" : String(value);
}

export function ReportCardScreen({ role }: Props) {
  const { user } = useAuth();
  const [children, setChildren] = useState<Child[]>([]);
  const [studentId, setStudentId] = useState(user?.studentId ?? "");
  const [sessions, setSessions] = useState<Item[]>([]);
  const [terms, setTerms] = useState<Item[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [termId, setTermId] = useState("");
  const [report, setReport] = useState<ReportCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");

  const partition = useMemo(() => ({
    accountId: user?.id ?? "",
    schoolId: user?.schoolId,
  }), [user?.id, user?.schoolId]);

  const loadOptions = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      if (role === "student") {
        const context = await apiRequest<{
          session?: Item | null;
          term?: Item | null;
          sessions?: Item[];
          terms?: Item[];
        }>("/student-portal/academic-context", { token });
        const sessionRows = context.sessions?.length ? context.sessions : context.session ? [context.session] : [];
        const termRows = context.terms?.length ? context.terms : context.term ? [context.term] : [];
        setSessions(sessionRows);
        setTerms(termRows);
        const currentSession = context.session ?? sessionRows.find((item) => item.isCurrent) ?? sessionRows[0];
        const currentTerm = context.term ?? termRows.find((item) => item.sessionId === currentSession?._id && item.isCurrent)
          ?? termRows.find((item) => item.sessionId === currentSession?._id) ?? termRows[0];
        setSessionId(currentSession?._id ?? "");
        setTermId(currentTerm?._id ?? "");
        setStudentId(user.studentId ?? "");
      } else {
        const [childRows, sessionRows, termRows] = await Promise.all([
          apiRequest<Child[]>("/parent/children", { token }),
          apiRequest<Item[]>("/sessions", { token }),
          apiRequest<Item[]>("/terms", { token }),
        ]);
        setChildren(childRows);
        setSessions(sessionRows);
        setTerms(termRows);
        setStudentId((current) => current || childRows[0]?._id || "");
        const currentSession = sessionRows.find((item) => item.isCurrent) ?? sessionRows[0];
        const currentTerm = termRows.find((item) => item.sessionId === currentSession?._id && item.isCurrent)
          ?? termRows.find((item) => item.sessionId === currentSession?._id) ?? termRows[0];
        setSessionId(currentSession?._id ?? "");
        setTermId(currentTerm?._id ?? "");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load report card options.");
    } finally {
      setLoading(false);
    }
  }, [role, user?.id, user?.studentId]);

  const loadReport = useCallback(async () => {
    if (!studentId || !sessionId || !termId || !user?.id) return;
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<{ reportCard: ReportCard }>(
        `/report-cards/student/${encodeURIComponent(studentId)}?sessionId=${encodeURIComponent(sessionId)}&termId=${encodeURIComponent(termId)}`,
        { token },
      );
      setReport(result.reportCard);
      setOffline(false);
      await offlineRepository.putCache(
        partition,
        "report-card",
        `${studentId}:${sessionId}:${termId}`,
        result.reportCard,
        30 * 60 * 1000,
      );
    } catch (caught) {
      const cached = await offlineRepository.getCache<ReportCard>(
        partition,
        "report-card",
        `${studentId}:${sessionId}:${termId}`,
        { allowStale: true },
      ).catch(() => null);
      if (cached) {
        setReport(cached.value);
        setOffline(true);
      } else {
        setError(caught instanceof Error ? caught.message : "Unable to load report card.");
        setReport(null);
      }
    }
  }, [studentId, sessionId, termId, user?.id, partition]);

  useEffect(() => { void loadOptions(); }, [loadOptions]);
  useEffect(() => { if (!loading) void loadReport(); }, [loading, loadReport]);

  const selectedChild = children.find((child) => child._id === studentId);
  const comments = report?.comments ?? {};

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Term report card</Text>
      <Text style={styles.subtitle}>{role === "student" ? "Your academic performance" : "Your child's academic performance"}</Text>
      {role === "parent" && (
        <>
          <Text style={styles.label}>Child</Text>
          <View style={styles.choices}>
            {children.map((child) => (
              <Pressable key={child._id} onPress={() => setStudentId(child._id)}>
                <Text style={[styles.choice, studentId === child._id && styles.choiceActive]}>{child.firstName} {child.lastName}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      <Text style={styles.label}>Session</Text>
      <View style={styles.choices}>
        {sessions.map((item) => (
          <Pressable key={item._id} onPress={() => {
            setSessionId(item._id);
            const nextTerm = terms.find((term) => term.sessionId === item._id && term.isCurrent)
              ?? terms.find((term) => term.sessionId === item._id);
            setTermId(nextTerm?._id ?? "");
          }}>
            <Text style={[styles.choice, sessionId === item._id && styles.choiceActive]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>Term</Text>
      <View style={styles.choices}>
        {terms.filter((item) => !item.sessionId || item.sessionId === sessionId).map((item) => (
          <Pressable key={item._id} onPress={() => setTermId(item._id)}>
            <Text style={[styles.choice, termId === item._id && styles.choiceActive]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>

      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 28 }} /> : null}
      {offline && <Text style={styles.offline}>Offline · saved report card may be out of date</Text>}
      {!!error && <Text style={styles.error}>{error}</Text>}

      {report && (
        <>
          <View style={styles.reportHeader}>
            <Text style={styles.schoolName}>STUDENT REPORT CARD</Text>
            <Text style={styles.studentName}>{report.student.firstName} {report.student.lastName}</Text>
            <Text style={styles.studentMeta}>{report.student.admissionNumber} · {report.student.className}</Text>
            <Text style={styles.studentMeta}>{report.session.name} · {report.term.name}</Text>
          </View>

          <View style={styles.summary}>
            <Metric label="Average" value={score(report.summary.averageScore)} />
            <Metric label="Class position" value={report.summary.positionLabel || score(report.summary.position)} />
            <Metric label="Subjects" value={String(report.summary.subjectsCount)} />
          </View>

          <Text style={styles.sectionTitle}>Subject performance</Text>
          <View style={styles.tableHeader}>
            <Text style={[styles.tableCell, styles.subjectCell]}>Subject</Text>
            <Text style={styles.tableCell}>CA1</Text>
            <Text style={styles.tableCell}>CA2</Text>
            <Text style={styles.tableCell}>Exam</Text>
            <Text style={styles.tableCell}>Total</Text>
            <Text style={styles.tableCell}>Grade</Text>
          </View>
          {report.results.map((item, index) => (
            <View key={`${item.subjectCode || item.subjectName}-${index}`} style={styles.tableRow}>
              <Text style={[styles.rowCell, styles.subjectCell]}>{item.subjectName}</Text>
              <Text style={styles.rowCell}>{score(item.ca1)}</Text>
              <Text style={styles.rowCell}>{score(item.ca2)}</Text>
              <Text style={styles.rowCell}>{score(item.exam)}</Text>
              <Text style={styles.rowCell}>{score(item.total)}</Text>
              <Text style={styles.rowCell}>{item.grade || "—"}</Text>
            </View>
          ))}

          <Text style={styles.sectionTitle}>Attendance</Text>
          <View style={styles.panel}>
            <Text style={styles.detail}>Present: {report.attendance?.present ?? 0}</Text>
            <Text style={styles.detail}>Absent: {report.attendance?.absent ?? 0}</Text>
            <Text style={styles.detail}>Late: {report.attendance?.late ?? 0}</Text>
            <Text style={styles.detail}>Attendance percentage: {report.attendance?.percentage ?? 0}%</Text>
          </View>

          <Text style={styles.sectionTitle}>Teacher comments</Text>
          <View style={styles.panel}>
            {Object.entries(comments).filter(([, value]) => typeof value === "string" && value.trim()).map(([key, value]) => (
              <View key={key} style={styles.comment}>
                <Text style={styles.commentLabel}>{key.replace(/([A-Z])/g, " $1")}</Text>
                <Text style={styles.detail}>{String(value)}</Text>
              </View>
            ))}
            {!Object.values(comments).some((value) => typeof value === "string" && value.trim()) && (
              <Text style={styles.detail}>No comments have been added yet.</Text>
            )}
          </View>
          {!!report.term.nextTermResumptionDate && (
            <Text style={styles.resumption}>Next term resumes: {new Date(report.term.nextTermResumptionDate).toLocaleDateString()}</Text>
          )}
        </>
      )}
      {!report && !loading && !error && (
        <View style={styles.empty}><Text style={styles.sectionTitle}>Report card not available</Text><Text style={styles.subtitle}>The school may not have generated or published this report yet.</Text></View>
      )}
      {!!selectedChild && <Text style={styles.footer}>Viewing {selectedChild.firstName} {selectedChild.lastName}</Text>}
    </ScrollView>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 18, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 26, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 19, marginTop: 6 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 17, marginBottom: 8 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, fontSize: 10, fontWeight: "700" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  reportHeader: { backgroundColor: "#0B6E99", borderRadius: 14, padding: 17, marginTop: 22, alignItems: "center" },
  schoolName: { color: "#CBEAF6", fontSize: 11, fontWeight: "900", letterSpacing: 1 },
  studentName: { color: "#FFFFFF", fontSize: 19, fontWeight: "900", marginTop: 10 },
  studentMeta: { color: "#E0F2F8", fontSize: 11, marginTop: 5 },
  summary: { flexDirection: "row", gap: 8, marginTop: 12 },
  metric: { flex: 1, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 11, padding: 11 },
  metricValue: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  metricLabel: { color: "#64748B", fontSize: 9, fontWeight: "700", marginTop: 4 },
  sectionTitle: { color: "#142B3A", fontSize: 15, fontWeight: "900", marginTop: 23, marginBottom: 10 },
  tableHeader: { flexDirection: "row", backgroundColor: "#E4EFF5", borderRadius: 8, paddingVertical: 10, paddingHorizontal: 6 },
  tableCell: { flex: 1, textAlign: "center", color: "#334155", fontSize: 9, fontWeight: "900" },
  subjectCell: { flex: 2.2, textAlign: "left" },
  tableRow: { flexDirection: "row", backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderBottomColor: "#EDF2F6", paddingVertical: 11, paddingHorizontal: 6 },
  rowCell: { flex: 1, textAlign: "center", color: "#475569", fontSize: 9 },
  panel: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 11, padding: 14 },
  detail: { color: "#475569", fontSize: 12, lineHeight: 19, marginTop: 4 },
  comment: { marginBottom: 10 },
  commentLabel: { color: "#0B6E99", fontSize: 10, fontWeight: "900", textTransform: "capitalize" },
  resumption: { color: "#0B6E99", backgroundColor: "#E4F4FA", borderRadius: 9, padding: 12, marginTop: 15, fontSize: 12, fontWeight: "800" },
  offline: { color: "#8A4B08", backgroundColor: "#FFF2D8", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 11 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 18, marginTop: 20 },
  footer: { color: "#94A3B8", fontSize: 10, textAlign: "center", marginTop: 20 },
});
