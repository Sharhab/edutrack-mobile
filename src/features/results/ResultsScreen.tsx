import { useCallback, useMemo, useRef, useState } from "react";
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
import { useFocusEffect } from "expo-router";

type Child = { _id: string; firstName?: string; middleName?: string; lastName?: string; admissionNumber?: string };
type ResultItem = {
  _id: string;
  subjectName?: string;
  subjectCode?: string;
  className?: string;
  sessionName?: string;
  termName?: string;
  session?: string;
  term?: string;
  total?: number | null;
  totalScore?: number | null;
  caScore?: number | null;
  examScore?: number | null;
  grade?: string;
  remark?: string;
  status?: string;
  published?: boolean;
  ca1?: number | null;
  ca2?: number | null;
  assignment?: number | null;
  exam?: number | null;
  scores?: Record<string, number | null>;
  assessmentScheme?: { components?: Array<{ key: string; label: string; enabled?: boolean; maxScore?: number }> };
};

type Props = { role: "student" | "parent" };
type SchoolBranding = { schoolName?: string; logoUrl?: string; themeColor?: string; brandColors?: { primary?: string } };
type AcademicContext = { session?: { name?: string } | null; term?: { name?: string } | null };

export function ResultsScreen({ role }: Props) {
  const { user } = useAuth();
  const [children, setChildren] = useState<Child[]>([]);
  const [studentId, setStudentId] = useState(user?.studentId ?? "");
  const [results, setResults] = useState<ResultItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  const [branding, setBranding] = useState<SchoolBranding | null>(null);
  const [academicContext, setAcademicContext] = useState<AcademicContext | null>(null);
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);
  const requestGeneration = useRef(0);

  const partition = useMemo(() => ({
    accountId: user?.id ?? "",
    schoolId: user?.schoolId,
  }), [user?.id, user?.schoolId]);

  const load = useCallback(async () => {
    if (!user?.id) return;
    const requestId = ++requestGeneration.current;
    let requestedStudentId = studentId;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (requestId !== requestGeneration.current) return;
      if (!token) throw new Error("Please sign in again.");

      let selectedStudentId = studentId;
      if (role === "student") {
        const profile = await apiRequest<{ id: string }>("/student-portal/me", { token });
        selectedStudentId = profile.id;
        requestedStudentId = profile.id;
        if (requestId !== requestGeneration.current) return;
        setStudentId(profile.id);
      } else {
        const linkedChildren = await apiRequest<Child[]>("/parent/children", { token });
        if (requestId !== requestGeneration.current) return;
        setChildren(linkedChildren);
        if (!selectedStudentId) selectedStudentId = linkedChildren[0]?._id ?? "";
        if (selectedStudentId && !linkedChildren.some((child) => child._id === selectedStudentId)) {
          selectedStudentId = linkedChildren[0]?._id ?? "";
        }
        requestedStudentId = selectedStudentId;
        setStudentId(selectedStudentId);
      }

      if (!selectedStudentId) {
        if (requestId === requestGeneration.current) setResults([]);
        return;
      }

      const resultsPath = role === "student"
        ? `/results/student/${encodeURIComponent(selectedStudentId)}`
        : `/parent/children/${encodeURIComponent(selectedStudentId)}/results`;
      const rows = await apiRequest<ResultItem[]>(resultsPath, { token });
      if (requestId !== requestGeneration.current) return;
      setResults(rows);
      setOffline(false);
      await offlineRepository.putCache(
        partition,
        "student-results",
        selectedStudentId,
        rows,
        30 * 60 * 1000,
      );
    } catch (caught) {
      const cacheKey = requestedStudentId || user?.studentId || "self";
      const cached = await offlineRepository.getCache<ResultItem[]>(
        partition, "student-results", cacheKey, { allowStale: true }
      ).catch(() => null);
      if (requestId !== requestGeneration.current) return;
      if (cached) {
        setResults(cached.value);
        setOffline(true);
      } else {
        setError(caught instanceof Error ? caught.message : "Unable to load results.");
      }
    } finally {
      if (requestId === requestGeneration.current) setLoading(false);
    }
  }, [role, user?.id, user?.studentId, partition, studentId]);

  useFocusEffect(useCallback(() => {
    let cancelled = false;
    async function loadStudentHeader() {
      if (role !== "student") return;
      try {
        const token = await sessionStorage.getToken();
        if (!token) return;
        const [brandResponse, period] = await Promise.all([
          apiRequest<{ branding?: SchoolBranding } | SchoolBranding>("/settings/school-profile/branding", { token }),
          apiRequest<AcademicContext>("/student-portal/academic-context", { token }),
        ]);
        if (!cancelled) {
          const resolvedBrand: SchoolBranding | null = "branding" in brandResponse ? brandResponse.branding ?? null : brandResponse;
          setBranding(resolvedBrand);
          setAcademicContext(period);
          setLogoLoadFailed(false);
        }
      } catch {
        // Results remain accessible if the supplementary school header is unavailable.
      }
    }
    void loadStudentHeader();
    void load();
    return () => { cancelled = true; requestGeneration.current += 1; };
  }, [load, role]));

  const selectedChild = children.find((child) => child._id === studentId);
  const rawLogoUrl = branding?.logoUrl?.trim() || "";
  const logoUrl = rawLogoUrl && !/^https?:\/\//i.test(rawLogoUrl)
    ? `${API_BASE_URL.replace(/\/api\/?$/, "")}/${rawLogoUrl.replace(/^\/+/, "")}`
    : rawLogoUrl;
  const brandColor = branding?.brandColors?.primary || branding?.themeColor || "#0B6E99";
  const currentPeriod = [academicContext?.session?.name, academicContext?.term?.name].filter(Boolean).join(" · ");
  const publishedResults = useMemo(() => results.filter((result) => result.published === true || result.status === "published" || result.status === "locked"), [results]);
  const grouped = useMemo(() => publishedResults.reduce<Record<string, ResultItem[]>>((groups, result) => {
    const key = [result.sessionName || result.session || "Academic session", result.termName || result.term || "Term"].join(" · ");
    (groups[key] ??= []).push(result);
    return groups;
  }, {}), [publishedResults]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.schoolHeader}>
        {role === "student" && !!logoUrl && !logoLoadFailed ? (
          <Image source={{ uri: logoUrl }} style={styles.schoolLogo} resizeMode="contain" onError={() => setLogoLoadFailed(true)} />
        ) : (
          <View style={styles.schoolLogoFallback}>
            <Text style={[styles.schoolLogoInitial, { color: brandColor }]}>{(branding?.schoolName || "S").trim().charAt(0).toUpperCase()}</Text>
          </View>
        )}
        <View style={styles.schoolHeaderCopy}>
          <Text style={styles.brand}>{branding?.schoolName || (role === "parent" ? "School workspace" : "School")}</Text>
          {role === "student" && !!currentPeriod && <Text style={styles.currentPeriod}>{currentPeriod}</Text>}
        </View>
      </View>
      <Text style={styles.title}>Academic results</Text>
      <Text style={styles.subtitle}>{role === "student" ? "Your published assessment results" : "Your children's published assessment results"}</Text>
      {role === "parent" && children.length > 0 && (
        <View style={styles.childChoices}>
          {children.map((child) => (
            <Pressable key={child._id} onPress={() => {
                if (studentId !== child._id) {
                  setResults([]);
                  setOffline(false);
                  setError("");
                }
                setStudentId(child._id);
              }}>
              <Text style={[styles.choice, studentId === child._id && styles.choiceActive]}>
                {[child.firstName, child.middleName, child.lastName].filter(Boolean).join(" ")}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      {role === "parent" && selectedChild && (
        <Text style={styles.selectedChild}>Viewing {[selectedChild.firstName, selectedChild.middleName, selectedChild.lastName].filter(Boolean).join(" ")} · {selectedChild.admissionNumber}</Text>
      )}
      {offline && <Text style={styles.offline}>Offline · saved results may be out of date</Text>}
      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 35 }} /> : publishedResults.length ? (
        Object.entries(grouped).map(([period, rows]) => (
          <View key={period} style={styles.period}>
            <Text style={styles.periodTitle}>{period}</Text>
            {rows.map((item) => (
              <View key={item._id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.subjectWrap}>
                    <Text style={styles.subject}>{item.subjectName || "Subject"}</Text>
                    {!!item.subjectCode && <Text style={styles.code}>{item.subjectCode}</Text>}
                  </View>
                  <Text style={styles.score}>{item.total ?? item.totalScore ?? "—"}</Text>
                </View>
                <View style={styles.scoreBreakdown}>
                  {(item.assessmentScheme?.components?.filter((component) => component.enabled !== false) ?? (
                    role === "parent"
                      ? [{ key: "caScore", label: "CA" }, { key: "examScore", label: "Exam" }]
                      : [
                          { key: "ca1", label: "CA 1" },
                          { key: "ca2", label: "CA 2" },
                          { key: "assignment", label: "Assignment" },
                          { key: "exam", label: "Exam" },
                        ]
                  )).map((component) => {
                    const value = item.scores?.[component.key] ?? (item as ResultItem)[component.key as keyof ResultItem] as number | null | undefined;
                    return (
                      <View key={component.key} style={styles.scoreComponent}>
                        <Text style={styles.componentLabel}>{component.label}</Text>
                        <Text style={styles.componentValue}>{value ?? "—"}{component.maxScore ? ` / ${component.maxScore}` : ""}</Text>
                      </View>
                    );
                  })}
                </View>
                <View style={styles.cardBottom}>
                  <Text style={styles.grade}>Grade {item.grade || "—"}</Text>
                  <Text style={styles.remark}>{item.remark || ""}</Text>
                </View>
              </View>
            ))}
          </View>
        ))
      ) : !error && !loading ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No results available</Text>
          <Text style={styles.subtitle}>Results will appear here when your school publishes them.</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 40 },
  schoolHeader: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, marginBottom: 10 },
  schoolLogo: { width: 58, height: 58, borderRadius: 14, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DCE6EE" },
  schoolLogoFallback: { width: 58, height: 58, borderRadius: 14, backgroundColor: "#DCEFF7", alignItems: "center", justifyContent: "center" },
  schoolLogoInitial: { fontSize: 24, fontWeight: "900" },
  schoolHeaderCopy: { flex: 1, minWidth: 0 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  currentPeriod: { color: "#64748B", fontSize: 12, fontWeight: "700", marginTop: 4 },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  childChoices: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 18 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 12, fontWeight: "700" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  selectedChild: { color: "#64748B", fontSize: 12, marginTop: 10 },
  offline: { color: "#8A4B08", backgroundColor: "#FFF2D8", borderRadius: 9, padding: 10, fontSize: 12, marginTop: 14 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, fontSize: 12, marginTop: 14 },
  period: { marginTop: 24 },
  periodTitle: { color: "#142B3A", fontSize: 16, fontWeight: "900", marginBottom: 10 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 13, borderWidth: 1, borderColor: "#E2EAF0", padding: 15, marginBottom: 9 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  subjectWrap: { flex: 1 },
  subject: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  code: { color: "#94A3B8", fontSize: 11, marginTop: 3 },
  score: { color: "#0B6E99", fontSize: 22, fontWeight: "900" },
  scoreBreakdown: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 12 },
  scoreComponent: { minWidth: "22%", flexGrow: 1, backgroundColor: "#F1F5F9", borderRadius: 8, padding: 9 },
  componentLabel: { color: "#64748B", fontSize: 9, fontWeight: "700" },
  componentValue: { color: "#1E293B", fontSize: 12, fontWeight: "900", marginTop: 4 },
  cardBottom: { flexDirection: "row", justifyContent: "space-between", marginTop: 12, borderTopWidth: 1, borderTopColor: "#EDF2F6", paddingTop: 10 },
  grade: { color: "#334155", fontSize: 12, fontWeight: "800" },
  remark: { color: "#64748B", fontSize: 11, maxWidth: "65%", textAlign: "right" },
  empty: { backgroundColor: "#FFFFFF", padding: 20, borderRadius: 13, marginTop: 24 },
  emptyTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900" },
});
