import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type Child = { _id: string; firstName?: string; middleName?: string; lastName?: string; admissionNumber?: string };
type AttendanceRecord = {
  _id: string;
  date?: string;
  status: "present" | "absent" | "late";
  className?: string;
  sessionName?: string;
  termName?: string;
  teacherName?: string;
};
type AttendanceResponse = { records?: AttendanceRecord[]; summary?: { total?: number; present?: number; absent?: number; late?: number; attendanceRate?: number } };

const moneyDate = (value?: string) => {
  if (!value) return "Date not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
};

export function ParentAttendanceScreen() {
  const { user } = useAuth();
  const [children, setChildren] = useState<Child[]>([]);
  const [studentId, setStudentId] = useState("");
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [summary, setSummary] = useState<AttendanceResponse["summary"] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(async (manual = false) => {
    const id = ++requestId.current;
    if (!user?.id) return;
    if (manual) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const childRows = await apiRequest<Child[]>("/parent/children", { token });
      if (id !== requestId.current) return;
      setChildren(childRows);
      const selectedId = studentId && childRows.some((child) => child._id === studentId)
        ? studentId : childRows[0]?._id ?? "";
      if (selectedId !== studentId) setStudentId(selectedId);
      if (!selectedId) {
        setRecords([]);
        setSummary(null);
        setOffline(false);
        return;
      }
      const response = await apiRequest<AttendanceResponse>(
        `/attendance?studentId=${encodeURIComponent(selectedId)}`,
        { token },
      );
      if (id !== requestId.current) return;
      setRecords(Array.isArray(response.records) ? response.records : []);
      setSummary(response.summary ?? null);
      setOffline(false);
    } catch (caught) {
      if (id !== requestId.current) return;
      setError(caught instanceof Error ? caught.message : "Unable to load attendance history.");
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [user?.id, studentId]);

  useEffect(() => { void load(); return () => { requestId.current += 1; }; }, [load]);

  const selectChild = (id: string) => {
    if (id === studentId) return;
    setRecords([]);
    setSummary(null);
    setStudentId(id);
  };

  const counts = summary ?? {
    total: records.length,
    present: records.filter((row) => row.status === "present").length,
    absent: records.filter((row) => row.status === "absent").length,
    late: records.filter((row) => row.status === "late").length,
    attendanceRate: records.length ? Math.round(records.filter((row) => row.status === "present").length / records.length * 100) : 0,
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Attendance history</Text>
      <Text style={styles.subtitle}>Review the attendance records recorded by your child&apos;s school.</Text>
      <Text style={styles.label}>Select child</Text>
      <View style={styles.choices}>
        {children.map((child) => (
          <Pressable key={child._id} onPress={() => selectChild(child._id)}>
            <Text style={[styles.choice, studentId === child._id && styles.choiceActive]}>
              {[child.firstName, child.middleName, child.lastName].filter(Boolean).join(" ")}
            </Text>
          </Pressable>
        ))}
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {offline && <Text style={styles.offline}>Offline · attendance may be out of date.</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : <>
        <View style={styles.summary}>
          <Text style={styles.summaryTitle}>Attendance summary</Text>
          <Text style={styles.rate}>{counts.attendanceRate ?? 0}%</Text>
          <Text style={styles.subtitle}>Present attendance rate · {counts.total ?? 0} recorded entries</Text>
          <View style={styles.counts}>
            <Text style={styles.present}>Present {counts.present ?? 0}</Text>
            <Text style={styles.absent}>Absent {counts.absent ?? 0}</Text>
            <Text style={styles.late}>Late {counts.late ?? 0}</Text>
          </View>
        </View>
        <Text style={styles.sectionTitle}>Recorded attendance</Text>
        {records.length ? records.map((record) => (
          <View key={record._id} style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.date}>{moneyDate(record.date)}</Text>
              <Text style={[styles.status, record.status === "present" ? styles.present : record.status === "absent" ? styles.absent : styles.late]}>{record.status.toUpperCase()}</Text>
            </View>
            <Text style={styles.className}>{record.className || "Class not recorded"}</Text>
            <Text style={styles.period}>{[record.sessionName, record.termName].filter(Boolean).join(" · ")}</Text>
            {!!record.teacherName && <Text style={styles.period}>Marked by {record.teacherName}</Text>}
          </View>
        )) : <View style={styles.empty}><Text style={styles.emptyTitle}>No attendance records</Text><Text style={styles.subtitle}>No attendance entries were found for this child.</Text></View>}
      </>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 42 },
  brand: { color: "#0B6E99", fontWeight: "900", fontSize: 17 },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 19, marginTop: 5 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 22, marginBottom: 9 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#E2E8F0", borderWidth: 1, borderRadius: 20, paddingHorizontal: 13, paddingVertical: 9, overflow: "hidden", fontSize: 12, fontWeight: "700" },
  choiceActive: { color: "#FFFFFF", backgroundColor: "#0B6E99", borderColor: "#0B6E99" },
  error: { color: "#B91C1C", marginTop: 14, fontSize: 12 },
  offline: { color: "#92400E", backgroundColor: "#FEF3C7", padding: 10, borderRadius: 9, marginTop: 12, fontSize: 12 },
  summary: { backgroundColor: "#FFFFFF", borderRadius: 15, padding: 18, marginTop: 22, borderWidth: 1, borderColor: "#E2EAF0" },
  summaryTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900" },
  rate: { color: "#0B6E99", fontSize: 34, fontWeight: "900", marginTop: 8 },
  counts: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", marginTop: 18, gap: 8 },
  present: { color: "#15803D", fontWeight: "900", fontSize: 12 },
  absent: { color: "#B91C1C", fontWeight: "900", fontSize: 12 },
  late: { color: "#B45309", fontWeight: "900", fontSize: 12 },
  sectionTitle: { color: "#1E293B", fontSize: 17, fontWeight: "900", marginTop: 24, marginBottom: 10 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 13, padding: 15, marginBottom: 9, borderWidth: 1, borderColor: "#E2EAF0" },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  date: { color: "#64748B", fontSize: 11, fontWeight: "700" },
  status: { fontSize: 10, fontWeight: "900" },
  className: { color: "#1E293B", fontWeight: "800", fontSize: 14, marginTop: 10 },
  period: { color: "#94A3B8", fontSize: 11, marginTop: 5 },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 13, padding: 20, marginTop: 8 },
  emptyTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900" },
});
