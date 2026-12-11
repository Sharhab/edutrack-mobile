import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";
import { offlineRepository } from "@/database/offlineRepository";

type SchoolClass = { _id: string; name: string };
type AttendanceRecord = {
  _id: string;
  studentId: string;
  studentName: string;
  classId?: string;
  className?: string;
  date: string;
  status: "present" | "absent" | "late";
  teacherName?: string;
  createdAt?: string;
};
type AttendanceSummary = {
  total: number;
  present: number;
  absent: number;
  late: number;
  attendanceRate: number;
};
type AttendanceResponse = { records?: AttendanceRecord[]; summary?: AttendanceSummary };

const emptySummary: AttendanceSummary = { total: 0, present: 0, absent: 0, late: 0, attendanceRate: 0 };

function Metric({ label, value, tone }: { label: string; value: string | number; tone: string }) {
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricValue, { color: tone }]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

export function AdminAttendanceScreen() {
  const { user } = useAuth();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [classId, setClassId] = useState("");
  const [date, setDate] = useState("");
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [summary, setSummary] = useState<AttendanceSummary>(emptySummary);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");

  const partition = useMemo(() => ({ accountId: user?.id ?? "", schoolId: user?.schoolId }), [user?.id, user?.schoolId]);

  const load = useCallback(async (manual = false, nextClassId = classId, nextDate = date) => {
    if (!user?.id) return;
    if (manual) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [classRows, attendance] = await Promise.all([
        apiRequest<SchoolClass[]>("/classes", { token }),
        apiRequest<AttendanceResponse>(
          `/attendance?${new URLSearchParams({
            ...(nextClassId ? { classId: nextClassId } : {}),
            ...(nextDate ? { date: nextDate } : {}),
          }).toString()}`,
          { token },
        ),
      ]);
      const nextRecords = attendance.records ?? [];
      const nextSummary = attendance.summary ?? {
        total: nextRecords.length,
        present: nextRecords.filter((row) => row.status === "present").length,
        absent: nextRecords.filter((row) => row.status === "absent").length,
        late: nextRecords.filter((row) => row.status === "late").length,
        attendanceRate: nextRecords.length
          ? Math.round((nextRecords.filter((row) => row.status === "present").length / nextRecords.length) * 100)
          : 0,
      };
      setClasses(classRows);
      setRecords(nextRecords);
      setSummary(nextSummary);
      setOffline(false);
      await offlineRepository.putCache(partition, "admin-attendance", `${nextClassId}:${nextDate}`, {
        classes: classRows,
        records: nextRecords,
        summary: nextSummary,
      }, 5 * 60 * 1000);
    } catch (caught) {
      const cached = await offlineRepository.getCache<{
        classes: SchoolClass[];
        records: AttendanceRecord[];
        summary: AttendanceSummary;
      }>(partition, "admin-attendance", `${nextClassId}:${nextDate}`, { allowStale: true }).catch(() => null);
      if (cached) {
        setClasses(cached.value.classes);
        setRecords(cached.value.records);
        setSummary(cached.value.summary);
        setOffline(true);
      } else {
        setError(caught instanceof Error ? caught.message : "Unable to load attendance records.");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id, partition, classId, date]);

  useEffect(() => { void load(); }, [load]);

  function applyFilters(nextClassId = classId, nextDate = date) {
    setClassId(nextClassId);
    setDate(nextDate);
    void load(true, nextClassId, nextDate);
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
    >
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Attendance monitoring</Text>
      <Text style={styles.subtitle}>Review student attendance records across your school, by class and date.</Text>
      {offline && <Text style={styles.offline}>Offline · showing saved attendance for these filters</Text>}
      {!!error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.filterCard}>
        <Text style={styles.sectionTitle}>Filter records</Text>
        <Text style={styles.label}>Class</Text>
        <View style={styles.choices}>
          <Pressable onPress={() => applyFilters("")}>
            <Text style={[styles.choice, !classId && styles.choiceActive]}>All classes</Text>
          </Pressable>
          {classes.map((item) => (
            <Pressable key={item._id} onPress={() => applyFilters(item._id)}>
              <Text style={[styles.choice, classId === item._id && styles.choiceActive]}>{item.name}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.label}>Date (YYYY-MM-DD)</Text>
        <TextInput
          value={date}
          onChangeText={setDate}
          placeholder="Leave blank for all dates"
          placeholderTextColor="#94A3B8"
          style={styles.input}
          autoCapitalize="none"
        />
        <View style={styles.filterActions}>
          <Pressable onPress={() => applyFilters()} style={styles.applyButton}>
            <Text style={styles.applyText}>Apply date</Text>
          </Pressable>
          <Pressable onPress={() => { setDate(""); applyFilters(classId, ""); }} style={styles.resetButton}>
            <Text style={styles.resetText}>Clear date</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.metrics}>
        <Metric label="Total records" value={summary.total} tone="#0B6E99" />
        <Metric label="Present" value={summary.present} tone="#15803D" />
        <Metric label="Absent" value={summary.absent} tone="#DC2626" />
        <Metric label="Late" value={summary.late} tone="#B45309" />
      </View>
      <View style={styles.rateCard}>
        <Text style={styles.rateLabel}>Attendance rate</Text>
        <Text style={styles.rateValue}>{summary.attendanceRate}%</Text>
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Attendance records ({records.length})</Text>
        <Pressable onPress={() => void load(true)}><Text style={styles.refresh}>Refresh</Text></Pressable>
      </View>
      {loading && !records.length ? (
        <ActivityIndicator color="#0B6E99" size="large" style={{ marginTop: 24 }} />
      ) : records.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No attendance records</Text>
          <Text style={styles.emptyText}>No records match the selected class and date filters.</Text>
        </View>
      ) : records.map((record) => (
        <View key={record._id} style={styles.record}>
          <View style={styles.recordTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.student}>{record.studentName || "Student"}</Text>
              <Text style={styles.meta}>{record.className || "Class not available"} · {record.date}</Text>
            </View>
            <Text style={[
              styles.status,
              record.status === "present" ? styles.present : record.status === "absent" ? styles.absent : styles.late,
            ]}>{record.status.toUpperCase()}</Text>
          </View>
          <Text style={styles.teacher}>Marked by: {record.teacherName || "Unknown teacher"}</Text>
        </View>
      ))}
      <Text style={styles.notice}>Attendance records are read-only in this mobile monitoring view. Changes must be made through the authorized class attendance workflow.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  offline: { color: "#8A4B08", backgroundColor: "#FFF2D8", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  filterCard: { backgroundColor: "#FFFFFF", borderRadius: 14, borderWidth: 1, borderColor: "#E2EAF0", padding: 15, marginTop: 22 },
  sectionTitle: { color: "#142B3A", fontSize: 15, fontWeight: "900" },
  label: { color: "#475569", fontSize: 11, fontWeight: "800", marginTop: 15, marginBottom: 8 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { color: "#475569", backgroundColor: "#F8FAFC", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 10, fontWeight: "800" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  input: { backgroundColor: "#F8FAFC", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, padding: 12, color: "#1E293B", fontSize: 13 },
  filterActions: { flexDirection: "row", gap: 9, marginTop: 12 },
  applyButton: { backgroundColor: "#0B6E99", borderRadius: 9, padding: 12, flex: 1, alignItems: "center" },
  applyText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  resetButton: { borderColor: "#CBD5E1", borderWidth: 1, borderRadius: 9, padding: 12, alignItems: "center" },
  resetText: { color: "#475569", fontSize: 11, fontWeight: "800" },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 },
  metric: { backgroundColor: "#FFFFFF", borderColor: "#E2EAF0", borderWidth: 1, borderRadius: 12, padding: 12, flexGrow: 1, minWidth: "46%" },
  metricValue: { fontSize: 21, fontWeight: "900" },
  metricLabel: { color: "#64748B", fontSize: 10, fontWeight: "700", marginTop: 5 },
  rateCard: { backgroundColor: "#E0F2FE", borderRadius: 12, padding: 15, marginTop: 9, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  rateLabel: { color: "#075985", fontSize: 12, fontWeight: "800" },
  rateValue: { color: "#075985", fontSize: 22, fontWeight: "900" },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 25, marginBottom: 10 },
  refresh: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  record: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginBottom: 8 },
  recordTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  student: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  meta: { color: "#94A3B8", fontSize: 10, marginTop: 5 },
  status: { overflow: "hidden", borderRadius: 7, paddingHorizontal: 8, paddingVertical: 6, fontSize: 9, fontWeight: "900" },
  present: { color: "#166534", backgroundColor: "#DCFCE7" },
  absent: { color: "#991B1B", backgroundColor: "#FEE2E2" },
  late: { color: "#92400E", backgroundColor: "#FEF3C7" },
  teacher: { color: "#64748B", fontSize: 10, marginTop: 10 },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 20, alignItems: "center" },
  emptyTitle: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  emptyText: { color: "#64748B", fontSize: 11, marginTop: 6, textAlign: "center" },
  notice: { color: "#64748B", backgroundColor: "#E8EEF4", padding: 12, borderRadius: 10, marginTop: 18, fontSize: 10, lineHeight: 16 },
});
