import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type SchoolAdmin = {
  _id: string;
  name: string;
  email?: string;
  isActive?: boolean;
  lastLogin?: string | null;
  status: "active" | "inactive" | "disabled" | "never_logged_in" | string;
};

type MonitoredSchool = {
  _id: string;
  name: string;
  slug?: string;
  email?: string;
  phone?: string;
  isActive: boolean;
  plan?: string;
  subscriptionStatus?: string;
  billingStatus?: string;
  totalStudents: number;
  activeStudents: number;
  schoolAdmins: SchoolAdmin[];
  adminStatus: string;
  lastAdminLogin?: string | null;
};

type MonitoringResponse = {
  summary: {
    totalSchools: number;
    totalStudents: number;
    activeSchools: number;
    inactiveSchools: number;
    neverLoggedInSchools: number;
  };
  schools: MonitoredSchool[];
  activeSince: string;
};

const dateLabel = (value?: string | null) =>
  value ? new Date(value).toLocaleString() : "Not recorded";

const statusLabel = (value?: string) =>
  (value || "unknown").replace(/_/g, " ");

export function SuperAdminMonitoringScreen() {
  const { user } = useAuth();
  const [data, setData] = useState<MonitoringResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (manual = false) => {
    if (!user?.id) return;
    if (manual) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<MonitoringResponse>("/super-admin/school-monitoring", { token });
      setData(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load school monitoring.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  const summary = data?.summary;
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
    >
      <Text style={styles.brand}>EduTrack · Super Admin</Text>
      <Text style={styles.title}>School monitoring</Text>
      <Text style={styles.subtitle}>
        School access and administrator sign-in activity are tracked separately. Recent administrator activity means a login within the last seven days.
      </Text>

      {summary && (
        <>
          <Text style={styles.sectionTitle}>School access</Text>
          <View style={styles.grid}>
            <SummaryCard label="Total schools" value={summary.totalSchools} />
            <SummaryCard label="Access enabled" value={data?.schools.filter((school) => school.isActive).length ?? 0} />
            <SummaryCard label="Access disabled" value={data?.schools.filter((school) => !school.isActive).length ?? 0} />
            <SummaryCard label="Total students" value={summary.totalStudents} />
          </View>

          <Text style={styles.sectionTitle}>Administrator activity · last 7 days</Text>
          <View style={styles.grid}>
            <SummaryCard label="Recently active" value={summary.activeSchools} />
            <SummaryCard label="No recent login" value={summary.inactiveSchools} />
            <SummaryCard label="Never logged in" value={summary.neverLoggedInSchools} />
          </View>
          <Text style={styles.note}>The activity figures describe school administrator login activity, not subscription or school access status. Activity window starts {dateLabel(data?.activeSince)}.</Text>
        </>
      )}

      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading && !data ? (
        <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} />
      ) : data?.schools.map((school) => (
        <View key={school._id} style={styles.schoolCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.schoolName}>{school.name}</Text>
            <Text style={[styles.pill, school.isActive ? styles.enabled : styles.disabled]}>
              {school.isActive ? "Access enabled" : "Access disabled"}
            </Text>
          </View>
          <Text style={styles.slug}>{school.slug ? school.slug + ".edutrack.cloud" : "Portal slug not set"}</Text>
          {!!school.email && <Text style={styles.meta}>{school.email}</Text>}
          <View style={styles.metrics}>
            <Metric label="Students" value={school.totalStudents} />
            <Metric label="Active students" value={school.activeStudents} />
          </View>
          <View style={styles.statusRow}>
            <Text style={styles.meta}>Plan: {statusLabel(school.plan)}</Text>
            <Text style={styles.meta}>Subscription: {statusLabel(school.subscriptionStatus || school.billingStatus)}</Text>
          </View>
          <Text style={styles.activity}>Administrator activity: {statusLabel(school.adminStatus)}</Text>
          <Text style={styles.meta}>Last administrator login: {dateLabel(school.lastAdminLogin)}</Text>

          <Text style={styles.adminHeading}>School administrators ({school.schoolAdmins.length})</Text>
          {school.schoolAdmins.length ? school.schoolAdmins.map((admin) => (
            <View key={admin._id} style={styles.adminRow}>
              <View style={styles.adminInfo}>
                <Text style={styles.adminName}>{admin.name || "School administrator"}</Text>
                {!!admin.email && <Text style={styles.meta}>{admin.email}</Text>}
                <Text style={styles.meta}>Last login: {dateLabel(admin.lastLogin)}</Text>
              </View>
              <Text style={[styles.adminStatus, admin.status === "active" ? styles.activeText : styles.mutedText]}>
                {statusLabel(admin.status)}
              </Text>
            </View>
          )) : <Text style={styles.meta}>No school administrator account found.</Text>}
        </View>
      ))}
      {!loading && data && data.schools.length === 0 && <Text style={styles.meta}>No schools found.</Text>}
      <Text style={styles.footer}>Pull down to refresh monitoring data.</Text>
    </ScrollView>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.summaryCard}>
      <Text style={styles.number}>{value.toLocaleString()}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return <View style={styles.metric}><Text style={styles.metricValue}>{value.toLocaleString()}</Text><Text style={styles.meta}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 18 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 7 },
  sectionTitle: { color: "#142B3A", fontSize: 16, fontWeight: "900", marginTop: 22, marginBottom: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  summaryCard: { flexGrow: 1, width: "47%", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 13 },
  number: { color: "#0B6E99", fontSize: 23, fontWeight: "900" },
  summaryLabel: { color: "#64748B", fontSize: 11, fontWeight: "700", marginTop: 5 },
  note: { color: "#64748B", fontSize: 11, lineHeight: 17, marginTop: 9 },
  schoolCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 14, padding: 15, marginTop: 13 },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  schoolName: { color: "#1E293B", fontSize: 15, fontWeight: "900", flex: 1 },
  pill: { overflow: "hidden", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, fontSize: 10, fontWeight: "900" },
  enabled: { color: "#166534", backgroundColor: "#DCFCE7" },
  disabled: { color: "#991B1B", backgroundColor: "#FEE2E2" },
  slug: { color: "#0B6E99", fontSize: 12, fontWeight: "700", marginTop: 8 },
  meta: { color: "#64748B", fontSize: 11, marginTop: 5 },
  metrics: { flexDirection: "row", gap: 10, marginTop: 12 },
  metric: { backgroundColor: "#F1F5F9", borderRadius: 9, padding: 10, minWidth: 105 },
  metricValue: { color: "#0B6E99", fontSize: 18, fontWeight: "900" },
  statusRow: { marginTop: 8 },
  activity: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 12, textTransform: "capitalize" },
  adminHeading: { color: "#1E293B", fontSize: 12, fontWeight: "900", marginTop: 16, marginBottom: 4 },
  adminRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderTopWidth: 1, borderTopColor: "#EDF2F6", paddingVertical: 10 },
  adminInfo: { flex: 1 },
  adminName: { color: "#334155", fontSize: 12, fontWeight: "800" },
  adminStatus: { fontSize: 10, fontWeight: "900", textTransform: "capitalize" },
  activeText: { color: "#15803D" },
  mutedText: { color: "#64748B" },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", padding: 11, borderRadius: 9, marginTop: 15, fontSize: 12 },
  footer: { color: "#94A3B8", textAlign: "center", fontSize: 11, marginTop: 24 },
});
