import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type StaffRecord = {
  teacherId: string;
  employeeId?: string;
  teacherName?: string;
  email?: string;
  designation?: string;
  status: string;
  clockInAt?: string | null;
  clockOutAt?: string | null;
  lateMinutes?: number;
  totalMinutes?: number;
};
type Summary = {
  totalTeachers: number; present: number; late: number; absent: number;
  halfDay: number; onLeave: number; excused: number; notClockedIn: number;
};
type DashboardData = {
  date: string; timezone?: string; isWorkingDay: boolean;
  summary: Summary; records: StaffRecord[];
};
const emptySummary: Summary = { totalTeachers: 0, present: 0, late: 0, absent: 0, halfDay: 0, onLeave: 0, excused: 0, notClockedIn: 0 };
function localDate() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return parts;
}
function time(value?: string | null) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });
}
function pretty(value: string) { return value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()); }

export function AdminStaffAttendanceScreen() {
  const [date, setDate] = useState(localDate);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<DashboardData>(`/teacher-attendance/dashboard?date=${encodeURIComponent(date)}`, { token });
      setData(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load staff attendance.");
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => { void load(); }, [load]);
  const summary = data?.summary ?? emptySummary;
  const records = useMemo(() => (data?.records ?? []).filter((row) => {
    const q = search.trim().toLowerCase();
    const matches = !q || [row.teacherName, row.employeeId, row.email, row.designation].some((v) => String(v ?? "").toLowerCase().includes(q));
    return matches && (filter === "all" || row.status === filter);
  }), [data, search, filter]);

  const metrics: Array<[string, number]> = [
    ["Total staff", summary.totalTeachers], ["Present", summary.present], ["Late", summary.late],
    ["Absent", summary.absent], ["Not clocked in", summary.notClockedIn],
  ];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Staff attendance</Text>
      <Text style={styles.subtitle}>Monitor staff arrival, departure and daily attendance records.</Text>
      <View style={styles.datePanel}>
        <Text style={styles.label}>Attendance date · Africa/Lagos</Text>
        <TextInput value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCapitalize="none" style={styles.dateInput} />
        <Pressable onPress={() => void load()} disabled={loading} style={styles.refreshButton}>
          <Text style={styles.refreshText}>{loading ? "Refreshing…" : "Refresh attendance"}</Text>
        </Pressable>
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {data && !data.isWorkingDay && <Text style={styles.warning}>This date is not configured as a working day. Attendance records may not be expected.</Text>}
      <View style={styles.metrics}>
        {metrics.map(([label, value]) => <View key={label} style={styles.metric}><Text style={styles.metricValue}>{loading ? "—" : value}</Text><Text style={styles.metricLabel}>{label}</Text></View>)}
      </View>
      <View style={styles.sectionHeader}>
        <View><Text style={styles.sectionTitle}>Staff records</Text><Text style={styles.meta}>{records.length} of {(data?.records ?? []).length} staff members</Text></View>
      </View>
      <TextInput value={search} onChangeText={setSearch} placeholder="Search name, employee ID or email" style={styles.search} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {["all", "present", "late", "absent", "not_clocked_in", "half_day", "on_leave", "excused"].map((status) => (
          <Pressable key={status} onPress={() => setFilter(status)} style={[styles.filter, filter === status && styles.filterActive]}>
            <Text style={[styles.filterText, filter === status && styles.filterTextActive]}>{status === "all" ? "All" : pretty(status)}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {loading && !data ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 28 }} /> : records.length === 0 ? (
        <View style={styles.empty}><Text style={styles.emptyTitle}>No matching staff records</Text><Text style={styles.meta}>Try another search or attendance status.</Text></View>
      ) : records.map((row) => (
        <View key={row.teacherId} style={styles.card}>
          <View style={styles.cardTop}>
            <View style={{ flex: 1 }}><Text style={styles.staffName}>{row.teacherName || "Staff member"}</Text><Text style={styles.meta}>{row.designation || "Staff"} · {row.employeeId || row.email || "No staff ID"}</Text></View>
            <Text style={[styles.status, row.status === "present" ? styles.present : row.status === "late" ? styles.late : row.status === "absent" ? styles.absent : styles.other]}>{pretty(row.status)}</Text>
          </View>
          <View style={styles.times}><Text style={styles.timeText}>Clock in  {time(row.clockInAt)}</Text><Text style={styles.timeText}>Clock out  {time(row.clockOutAt)}</Text></View>
          {(row.lateMinutes ?? 0) > 0 && <Text style={styles.meta}>Late by {row.lateMinutes} minutes</Text>}
        </View>
      ))}
      <Text style={styles.footer}>Attendance records are read-only in this monitoring view.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 18, paddingTop: 28, paddingBottom: 48 },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 14 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  datePanel: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DCE6EE", borderRadius: 15, padding: 14, marginTop: 18 },
  label: { color: "#475569", fontSize: 11, fontWeight: "900", marginBottom: 8 },
  dateInput: { backgroundColor: "#F7FAFC", borderWidth: 1, borderColor: "#DCE6EE", borderRadius: 10, padding: 12, color: "#142B3A", fontSize: 13 },
  refreshButton: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 12, alignItems: "center", marginTop: 10 },
  refreshText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 11, marginTop: 12, fontSize: 11 },
  warning: { color: "#92400E", backgroundColor: "#FEF3C7", borderRadius: 9, padding: 11, marginTop: 12, fontSize: 11 },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 15 },
  metric: { width: "30%", flexGrow: 1, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 12 },
  metricValue: { color: "#0B6E99", fontSize: 21, fontWeight: "900" },
  metricLabel: { color: "#64748B", fontSize: 9, fontWeight: "800", marginTop: 4 },
  sectionHeader: { marginTop: 23, marginBottom: 10 },
  sectionTitle: { color: "#142B3A", fontSize: 16, fontWeight: "900" },
  meta: { color: "#94A3B8", fontSize: 10, marginTop: 5 },
  search: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DCE6EE", borderRadius: 10, padding: 12, fontSize: 12, color: "#142B3A" },
  filters: { gap: 7, paddingVertical: 11 },
  filter: { borderWidth: 1, borderColor: "#DCE6EE", borderRadius: 18, paddingHorizontal: 11, paddingVertical: 8, backgroundColor: "#FFFFFF" },
  filterActive: { backgroundColor: "#0B6E99", borderColor: "#0B6E99" },
  filterText: { color: "#36546A", fontSize: 10, fontWeight: "800" },
  filterTextActive: { color: "#FFFFFF" },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 13, marginTop: 8 },
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  staffName: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  status: { borderRadius: 16, paddingHorizontal: 9, paddingVertical: 6, overflow: "hidden", fontSize: 9, fontWeight: "900" },
  present: { color: "#047857", backgroundColor: "#D1FAE5" },
  late: { color: "#92400E", backgroundColor: "#FEF3C7" },
  absent: { color: "#B91C1C", backgroundColor: "#FEE2E2" },
  other: { color: "#475569", backgroundColor: "#E2E8F0" },
  times: { flexDirection: "row", flexWrap: "wrap", gap: 14, marginTop: 12 },
  timeText: { color: "#475569", fontSize: 10, fontWeight: "700" },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 13, padding: 20, alignItems: "center", marginTop: 8 },
  emptyTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  footer: { color: "#94A3B8", fontSize: 10, textAlign: "center", marginTop: 22 },
});
