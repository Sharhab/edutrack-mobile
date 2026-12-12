import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { apiRequest } from "@/api/client";
import { API_BASE_URL } from "@/api/config";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";
import { offlineRepository } from "@/database/offlineRepository";
import { shareCumulativeReportCardPdf, shareTermReportCardPdf } from "@/services/reportCardPdf";

type Item = { _id: string; name: string; isCurrent?: boolean; sessionId?: string | { _id?: string } };

function getSessionId(value: Item["sessionId"]): string {
  if (!value) return "";
  return typeof value === "object" ? String(value._id ?? "") : String(value);
}

function belongsToSession(term: Item, selectedSessionId: string): boolean {
  const owner = getSessionId(term.sessionId);
  return !owner || owner === selectedSessionId;
}
type Child = { _id: string; firstName?: string; middleName?: string; lastName?: string; admissionNumber?: string };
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
  student: { firstName: string; middleName?: string; lastName: string; admissionNumber: string; gender?: string; className?: string; classLevel?: string };
  session: { name: string };
  term: { name: string; nextTermResumptionDate?: string | null };
  results: SubjectResult[];
  summary: {
    subjectsCount: number;
    subjectsOffered?: number;
    totalScore?: number | null;
    averageScore: number | null;
    position?: number | null;
    positionLabel?: string;
    classAverage?: number | null;
    highestInClass?: number | null;
    lowestInClass?: number | null;
    rankedStudents?: number;
  };
  attendance?: { total?: number; present?: number; absent?: number; late?: number; percentage?: number };
  gradingScale?: Array<{ grade: string; minScore: number; maxScore: number; remark: string }>;
  traitAssessment?: {
    psychomotor?: Array<{ traitKey: string; traitName: string; rating: number }>;
    affective?: Array<{ traitKey: string; traitName: string; rating: number }>;
    teacherComment?: string;
  } | null;
  comments?: Record<string, unknown>;
};

type CumulativeReport = {
  student: ReportCard["student"];
  session: { name: string };
  terms: Array<{ _id: string; name: string; order?: number }>;
  subjects: Array<{
    subjectName: string;
    subjectCode?: string;
    terms: Record<string, { score: number | null; grade?: string; remark?: string; hasResult?: boolean }>;
    average: number | null;
    cumulativeGrade?: string;
    cumulativeRemark?: string;
  }>;
  termSummaries: Array<{ termName: string; averageScore: number | null; grade?: string; remark?: string }>;
  summary: {
    averageScore: number | null;
    grade?: string;
    remark?: string;
    position?: number | null;
    positionLabel?: string;
    classSize?: number;
    subjectsCount?: number;
  };
  attendance?: { total?: number; present?: number; absent?: number; late?: number; percentage?: number };
};

type Props = { role: "student" | "parent" };

type SchoolBranding = {
  schoolName?: string;
  email?: string;
  phone?: string;
  address?: string;
  principalName?: string;
  motto?: string;
  logoUrl?: string;
  themeColor?: string;
  brandColors?: { primary?: string };
  principalSignature?: string;
  schoolStamp?: string;
};

function score(value: number | null | undefined) {
  return value === null || value === undefined ? "—" : String(value);
}

function formatSubjectName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleUpperCase("en");
}

function formatAcademicDate(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  }).format(date);
}

function traitRatingLabel(rating: number) {
  return ({ 5: "Excellent", 4: "Very Good", 3: "Good", 2: "Fair", 1: "Needs Improvement" } as Record<number, string>)[rating] ?? "—";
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
  const [schoolBranding, setSchoolBranding] = useState<SchoolBranding | null>(null);
  const [cumulativeReport, setCumulativeReport] = useState<CumulativeReport | null>(null);
  const [viewMode, setViewMode] = useState<"term" | "annual">("term");
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const reportRequestId = useRef(0);
  const [reportLoading, setReportLoading] = useState(false);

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
      const brandingResponse = await apiRequest<{ branding?: SchoolBranding } | SchoolBranding>("/settings/school-profile/branding", { token }).catch(() => null);
      const branding: SchoolBranding | null = brandingResponse && "branding" in brandingResponse ? brandingResponse.branding ?? null : brandingResponse;
      if (branding) setSchoolBranding(branding);
      if (role === "student") {
        const [context, profile] = await Promise.all([
          apiRequest<{
            session?: Item | null;
            term?: Item | null;
            sessions?: Item[];
            terms?: Item[];
          }>("/student-portal/academic-context", { token }),
          apiRequest<{ id: string }>("/student-portal/me", { token }),
        ]);
        if (!profile.id) throw new Error("Your student account is not linked to a student record.");
        const sessionRows = context.sessions?.length ? context.sessions : context.session ? [context.session] : [];
        const termRows = context.terms?.length ? context.terms : context.term ? [context.term] : [];
        setSessions(sessionRows);
        setTerms(termRows);
        const currentSession = context.session ?? sessionRows.find((item) => item.isCurrent) ?? sessionRows[0];
        const sessionTerms = termRows.filter((item) => belongsToSession(item, currentSession?._id ?? ""));
        const contextTerm = context.term && belongsToSession(context.term, currentSession?._id ?? "") ? context.term : undefined;
        const currentTerm = contextTerm ?? sessionTerms.find((item) => item.isCurrent) ?? sessionTerms[0];
        setSessionId(currentSession?._id ?? "");
        setTermId(currentTerm?._id ?? "");
        setStudentId(profile.id);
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
        const sessionTerms = termRows.filter((item) => belongsToSession(item, currentSession?._id ?? ""));
        const currentTerm = sessionTerms.find((item) => item.isCurrent) ?? sessionTerms[0];
        setSessionId(currentSession?._id ?? "");
        setTermId(currentTerm?._id ?? "");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load report card options.");
    } finally {
      setLoading(false);
    }
  }, [role, user?.id]);

  const loadReport = useCallback(async () => {
    if (!studentId || !sessionId || (viewMode === "term" && !termId) || !user?.id) return;
    const requestId = ++reportRequestId.current;
    setReportLoading(true);
    setError("");
    setReport(null);
    setCumulativeReport(null);
    const cacheKey = viewMode === "term"
      ? `term:${studentId}:${sessionId}:${termId}`
      : `annual:${studentId}:${sessionId}`;

    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");

      if (viewMode === "annual") {
        const result = await apiRequest<{ report: CumulativeReport }>(
          `/report-cards/student/${encodeURIComponent(studentId)}/cumulative?sessionId=${encodeURIComponent(sessionId)}`,
          { token },
        );
        if (requestId !== reportRequestId.current) return;
        setCumulativeReport(result.report);
        setOffline(false);
        await offlineRepository.putCache(partition, "report-card", cacheKey, result.report, 30 * 60 * 1000);
      } else {
        const result = await apiRequest<{ reportCard: ReportCard }>(
          `/report-cards/student/${encodeURIComponent(studentId)}?sessionId=${encodeURIComponent(sessionId)}&termId=${encodeURIComponent(termId)}`,
          { token },
        );
        if (requestId !== reportRequestId.current) return;
        setReport(result.reportCard);
        setOffline(false);
        await offlineRepository.putCache(partition, "report-card", cacheKey, result.reportCard, 30 * 60 * 1000);
      }
    } catch (caught) {
      if (requestId !== reportRequestId.current) return;
      if (viewMode === "annual") {
        const cached = await offlineRepository.getCache<CumulativeReport>(
          partition, "report-card", cacheKey, { allowStale: true }
        ).catch(() => null);
        if (requestId !== reportRequestId.current) return;
        if (cached) {
          setCumulativeReport(cached.value);
          setOffline(true);
        } else {
          setError(caught instanceof Error ? caught.message : "Unable to load cumulative report.");
        }
      } else {
        const cached = await offlineRepository.getCache<ReportCard>(
          partition, "report-card", cacheKey, { allowStale: true }
        ).catch(() => null);
        if (requestId !== reportRequestId.current) return;
        if (cached) {
          setReport(cached.value);
          setOffline(true);
        } else {
          setError(caught instanceof Error ? caught.message : "Unable to load report card.");
        }
      }
    } finally {
      if (requestId === reportRequestId.current) setReportLoading(false);
    }
  }, [studentId, sessionId, termId, viewMode, user?.id, partition]);

  useEffect(() => { void loadOptions(); }, [loadOptions]);
  useEffect(() => {
    if (!loading) void loadReport();
    return () => { reportRequestId.current += 1; };
  }, [loading, loadReport]);

  const selectedChild = children.find((child) => child._id === studentId);
  const rawLogoUrl = schoolBranding?.logoUrl?.trim() || "";
  const schoolLogoUrl = rawLogoUrl && !/^https?:\/\//i.test(rawLogoUrl)
    ? API_BASE_URL.replace(/\/api\/?$/, "") + "/" + rawLogoUrl.replace(/^\/+/, "")
    : rawLogoUrl;
  const comments = report?.comments ?? {};

  async function exportPdf() {
    setExporting(true);
    setError("");
    try {
      if (viewMode === "annual" && cumulativeReport) {
        await shareCumulativeReportCardPdf(cumulativeReport, schoolBranding ?? undefined);
      } else if (viewMode === "term" && report) {
        await shareTermReportCardPdf(report, schoolBranding ?? undefined);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to export report card.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.brandHeader}>
        {role === "student" && schoolLogoUrl ? <Image source={{ uri: schoolLogoUrl }} style={styles.brandLogo} resizeMode="contain" /> : null}
        <View style={{ flex: 1 }}><Text style={styles.brand}>{schoolBranding?.schoolName || "School workspace"}</Text></View>
      </View>
      <Text style={styles.title}>Term report card</Text>
      <Text style={styles.subtitle}>{role === "student" ? "Your academic performance" : "Your child's academic performance"}</Text>
      {role === "parent" && (
        <>
          <Text style={styles.label}>Child</Text>
          <View style={styles.choices}>
            {children.map((child) => (
              <Pressable key={child._id} onPress={() => {
                if (studentId !== child._id) {
                  setReport(null);
                  setCumulativeReport(null);
                  setOffline(false);
                  setError("");
                }
                setStudentId(child._id);
              }}>
                <Text style={[styles.choice, studentId === child._id && styles.choiceActive]}>{[child.firstName, child.middleName, child.lastName].filter(Boolean).join(" ")}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      <View style={styles.modeChoices}>
        <Pressable onPress={() => setViewMode("term")}><Text style={[styles.modeChoice, viewMode === "term" && styles.modeChoiceActive]}>Term report</Text></Pressable>
        <Pressable onPress={() => setViewMode("annual")}><Text style={[styles.modeChoice, viewMode === "annual" && styles.modeChoiceActive]}>Annual report</Text></Pressable>
      </View>
      <Pressable
        disabled={exporting || reportLoading || (viewMode === "term" ? !report : !cumulativeReport)}
        onPress={() => void exportPdf()}
        style={[styles.exportButton, (exporting || (viewMode === "term" ? !report : !cumulativeReport)) && styles.exportDisabled]}
      >
        <Text style={styles.exportText}>{exporting ? "Preparing PDF…" : "Export / share PDF"}</Text>
      </Pressable>
      <Text style={styles.label}>Session</Text>
      <View style={styles.choices}>
        {sessions.map((item) => (
          <Pressable key={item._id} onPress={() => {
            setSessionId(item._id);
            const sessionTerms = terms.filter((term) => belongsToSession(term, item._id));
            const nextTerm = sessionTerms.find((term) => term.isCurrent) ?? sessionTerms[0];
            setTermId(nextTerm?._id ?? "");
          }}>
            <Text style={[styles.choice, sessionId === item._id && styles.choiceActive]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>
      {viewMode === "term" && (
        <>
          <Text style={styles.label}>Term</Text>
          <View style={styles.choices}>
            {terms.filter((item) => belongsToSession(item, sessionId)).map((item) => (
              <Pressable key={item._id} onPress={() => setTermId(item._id)}>
                <Text style={[styles.choice, termId === item._id && styles.choiceActive]}>{item.name}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}

      {(loading || reportLoading) ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 28 }} /> : null}
      {offline && <Text style={styles.offline}>Offline · saved report card may be out of date</Text>}
      {!!error && <Text style={styles.error}>{error}</Text>}

      {!reportLoading && cumulativeReport && viewMode === "annual" && (
        <>
          <View style={styles.reportHeader}>
            <Text style={styles.schoolName}>CUMULATIVE ANNUAL REPORT</Text>
            <Text style={styles.studentName}>{[cumulativeReport.student.firstName, cumulativeReport.student.middleName, cumulativeReport.student.lastName].filter(Boolean).join(" ")}</Text>
            <Text style={styles.studentMeta}>{cumulativeReport.student.admissionNumber} · {cumulativeReport.student.className}</Text>
            <Text style={styles.studentMeta}>{cumulativeReport.session.name}</Text>
          </View>
          <View style={styles.summary}>
            <Metric label="Annual average" value={score(cumulativeReport.summary.averageScore)} />
            <Metric label="Class position" value={cumulativeReport.summary.positionLabel || score(cumulativeReport.summary.position)} />
            <Metric label="Grade" value={cumulativeReport.summary.grade || "—"} />
            <Metric label="Subjects" value={String(cumulativeReport.summary.subjectsCount ?? 0)} />
          </View>
          <Text style={styles.sectionTitle}>Annual subject performance</Text>
          {cumulativeReport.subjects.map((subject, index) => (
            <View key={subject.subjectCode || `${subject.subjectName}-${index}`} style={styles.subjectCard}>
              <View style={styles.subjectHeader}>
                <Text style={styles.subjectName}>{formatSubjectName(subject.subjectName)}</Text>
                <Text style={styles.subjectAverage}>{score(subject.average)}</Text>
              </View>
              <View style={styles.termScores}>
                {cumulativeReport.terms.map((term) => (
                  <Text key={term._id} style={styles.termScore}>{term.name}: {score(subject.terms[term._id]?.score)}</Text>
                ))}
              </View>
              <Text style={styles.gradeLine}>Grade {subject.cumulativeGrade || "—"} · {subject.cumulativeRemark || ""}</Text>
            </View>
          ))}
          <Text style={styles.sectionTitle}>Term summaries</Text>
          {cumulativeReport.termSummaries.map((term) => (
            <View key={term.termName} style={styles.panel}>
              <Text style={styles.commentLabel}>{term.termName}</Text>
              <Text style={styles.detail}>Average: {score(term.averageScore)} · Grade {term.grade || "—"}</Text>
              <Text style={styles.detail}>{term.remark || ""}</Text>
            </View>
          ))}
          <Text style={styles.sectionTitle}>Annual attendance</Text>
          <View style={styles.panel}>
            <Text style={styles.detail}>Present: {cumulativeReport.attendance?.present ?? 0}</Text>
            <Text style={styles.detail}>Absent: {cumulativeReport.attendance?.absent ?? 0}</Text>
            <Text style={styles.detail}>Late: {cumulativeReport.attendance?.late ?? 0}</Text>
            <Text style={styles.detail}>Attendance percentage: {cumulativeReport.attendance?.percentage ?? 0}%</Text>
          </View>
        </>
      )}

      {!reportLoading && report && viewMode === "term" && (
        <>
          <View style={styles.reportHeader}>
            <Text style={styles.schoolName}>STUDENT REPORT CARD</Text>
            <Text style={styles.studentName}>{[report.student.firstName, report.student.middleName, report.student.lastName].filter(Boolean).join(" ")}</Text>
            <Text style={styles.studentMeta}>{report.student.admissionNumber} · {report.student.className}</Text>
            <Text style={styles.studentMeta}>{report.session.name} · {report.term.name}</Text>
          </View>

          <View style={styles.summary}>
            <Metric label="Average" value={score(report.summary.averageScore)} />
            <Metric label="Total score" value={score(report.summary.totalScore)} />
            <Metric label="Class position" value={report.summary.positionLabel || score(report.summary.position)} />
            <Metric label="Subjects scored / offered" value={`${report.summary.subjectsCount} / ${report.summary.subjectsOffered ?? report.summary.subjectsCount}`} />
            <Metric label="Class average" value={score(report.summary.classAverage)} />
            <Metric label="Highest in class" value={score(report.summary.highestInClass)} />
            <Metric label="Lowest in class" value={score(report.summary.lowestInClass)} />
            <Metric label="Students ranked" value={report.summary.rankedStudents == null ? "—" : String(report.summary.rankedStudents)} />
          </View>

          <Text style={styles.sectionTitle}>Subject performance</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View>
              <View style={styles.tableHeader}>
                <Text style={[styles.tableCell, styles.subjectCell]}>Subject</Text>
                <Text style={styles.tableCell}>CA1</Text>
                <Text style={styles.tableCell}>CA2</Text>
                <Text style={styles.tableCell}>Assignment</Text>
                <Text style={styles.tableCell}>Exam</Text>
                <Text style={styles.tableCell}>Total</Text>
                <Text style={styles.tableCell}>Grade</Text>
                <Text style={styles.tableCell}>Remark</Text>
              </View>
              {report.results.map((item, index) => (
                <View key={`${item.subjectCode || item.subjectName}-${index}`} style={styles.tableRow}>
                  <Text style={[styles.rowCell, styles.subjectCell]}>{formatSubjectName(item.subjectName)}</Text>
                  <Text style={styles.rowCell}>{score(item.ca1)}</Text>
                  <Text style={styles.rowCell}>{score(item.ca2)}</Text>
                  <Text style={styles.rowCell}>{score(item.assignment)}</Text>
                  <Text style={styles.rowCell}>{score(item.exam)}</Text>
                  <Text style={styles.rowCell}>{score(item.total)}</Text>
                  <Text style={styles.rowCell}>{item.grade || "—"}</Text>
                  <Text style={styles.rowCell}>{item.remark || "—"}</Text>
                </View>
              ))}
            </View>
          </ScrollView>

          {!!report.traitAssessment && (
            <>
              <Text style={styles.sectionTitle}>Psychomotor & affective development</Text>
              <View style={styles.panel}>
                {[{ title: "Psychomotor skills", traits: report.traitAssessment.psychomotor ?? [] }, { title: "Affective traits", traits: report.traitAssessment.affective ?? [] }].map((group) => (
                  <View key={group.title} style={styles.comment}>
                    <Text style={styles.commentLabel}>{group.title}</Text>
                    {group.traits.length ? group.traits.map((trait) => (
                      <Text key={trait.traitKey} style={styles.detail}>{trait.traitName}: {trait.rating} - {traitRatingLabel(trait.rating)}</Text>
                    )) : <Text style={styles.detail}>No assessment recorded.</Text>}
                  </View>
                ))}
                {!!report.traitAssessment.teacherComment?.trim() && <Text style={styles.detail}>Class teacher&apos;s trait comment: {report.traitAssessment.teacherComment}</Text>}
              </View>
            </>
          )}
          {!!report.gradingScale?.length && (
            <>
              <Text style={styles.sectionTitle}>Grading scale</Text>
              <View style={styles.panel}>
                {[...report.gradingScale].sort((a, b) => a.minScore - b.minScore).map((band) => (
                  <Text key={band.grade} style={styles.detail}>{band.grade}: {band.minScore}–{band.maxScore} · {band.remark}</Text>
                ))}
              </View>
            </>
          )}
          <Text style={styles.sectionTitle}>Attendance</Text>
          <View style={styles.panel}>
            <Text style={styles.detail}>Total days: {report.attendance?.total ?? "—"}</Text>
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
            <Text style={styles.resumption}>Next term resumes: {formatAcademicDate(report.term.nextTermResumptionDate)}</Text>
          )}
        </>
      )}
      {!report && !(viewMode === "annual" && cumulativeReport) && !loading && !reportLoading && !error && (
        <View style={styles.empty}><Text style={styles.sectionTitle}>Report card not available</Text><Text style={styles.subtitle}>The school may not have generated or published this report yet.</Text></View>
      )}
      {!!selectedChild && <Text style={styles.footer}>Viewing {[selectedChild.firstName, selectedChild.middleName, selectedChild.lastName].filter(Boolean).join(" ")}</Text>}
    </ScrollView>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 18, paddingTop: 54, paddingBottom: 45 },
  brandHeader: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, marginBottom: 8 },
  brandLogo: { width: 52, height: 52, borderRadius: 12, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DCE6EE" },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 26, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 19, marginTop: 6 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 17, marginBottom: 8 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, fontSize: 10, fontWeight: "700" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  modeChoices: { flexDirection: "row", gap: 8, marginTop: 18 },
  exportButton: { alignSelf: "flex-start", backgroundColor: "#0B6E99", borderRadius: 9, paddingHorizontal: 14, paddingVertical: 10, marginTop: 12 },
  exportText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  exportDisabled: { opacity: 0.45 },
  modeChoice: { color: "#64748B", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingHorizontal: 13, paddingVertical: 9, fontSize: 11, fontWeight: "800" },
  modeChoiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  subjectCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 11, padding: 13, marginBottom: 8 },
  subjectHeader: { flexDirection: "row", justifyContent: "space-between" },
  subjectName: { color: "#1E293B", fontSize: 12, fontWeight: "900", flex: 1 },
  subjectAverage: { color: "#0B6E99", fontSize: 14, fontWeight: "900" },
  termScores: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 9 },
  termScore: { color: "#64748B", fontSize: 10 },
  gradeLine: { color: "#475569", fontSize: 10, fontWeight: "800", marginTop: 8 },
  reportHeader: { backgroundColor: "#0B6E99", borderRadius: 14, padding: 17, marginTop: 22, alignItems: "center" },
  schoolName: { color: "#CBEAF6", fontSize: 11, fontWeight: "900", letterSpacing: 1 },
  studentName: { color: "#FFFFFF", fontSize: 19, fontWeight: "900", marginTop: 10 },
  studentMeta: { color: "#E0F2F8", fontSize: 11, marginTop: 5 },
  summary: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  metric: { width: "48%", flexGrow: 1, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 11, padding: 11 },
  metricValue: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  metricLabel: { color: "#64748B", fontSize: 9, fontWeight: "700", marginTop: 4 },
  sectionTitle: { color: "#142B3A", fontSize: 15, fontWeight: "900", marginTop: 23, marginBottom: 10 },
  tableHeader: { flexDirection: "row", backgroundColor: "#E4EFF5", borderRadius: 8, paddingVertical: 10, paddingHorizontal: 6, minWidth: 760 },
  tableCell: { flex: 1, textAlign: "center", color: "#334155", fontSize: 9, fontWeight: "900" },
  subjectCell: { flex: 2.2, textAlign: "left" },
  tableRow: { flexDirection: "row", backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderBottomColor: "#EDF2F6", paddingVertical: 11, paddingHorizontal: 6, minWidth: 760 },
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
