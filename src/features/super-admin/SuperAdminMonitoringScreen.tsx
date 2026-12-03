import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";
import { useAuth } from "@/contexts/AuthContext";

type Admin = { _id: string; name: string; email: string; status: string; lastLogin?: string | null; isActive: boolean };
type School = {
  _id: string; name: string; slug?: string; email?: string; phone?: string;
  isActive: boolean; plan?: string; subscriptionStatus?: string; billingStatus?: string;
  totalStudents: number; activeStudents: number; schoolAdmins: Admin[];
  adminStatus: "active" | "inactive" | "disabled" | "never_logged_in";
  lastAdminLogin?: string | null;
};
type Monitoring = {
  summary: { totalSchools: number; totalStudents: number; activeSchools: number; inactiveSchools: number; neverLoggedInSchools: number };
  schools: School[];
  activeSince: string;
};

export function SuperAdminMonitoringScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<Monitoring | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (manual = false) => {
    if (!user?.id) return;
    manual ? setRefreshing(true) : setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      setData(await apiRequest<Monitoring>("/super-admin/school-monitoring", { token }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load school monitoring.");
    } finally { setLoading(false); setRefreshing(false); }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  const statusLabel: Record<School["adminStatus"], string> = {
    active: "Admin active",
    inactive: "Admin inactive",
    disabled: "Admin disabled",
    never_logged_in: "No admin login",
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}>
      <Text style={styles.brand}>EduTrack · Super Admin</Text>
      <Text style={styles.title}>School monitoring</Text>
      <Text style={styles.subtitle}>Monitor tenant access, student counts and school administrator activity. Active administrator status means a login within the last seven days.</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" size="large" style={{ marginTop: 30 }} /> : data && (
        <>
          <View style={styles.metrics}>
            <Metric label="Schools" value={data.summary.totalSchools} />
            <Metric label="Students" value={data.summary.totalStudents} />
            <Metric label="Active admins" value={data.summary.activeSchools} />
            <Metric label="No login yet" value={data.summary.neverLoggedInSchools} />
          </View>
          <Text style={styles.sectionTitle}>Tenant activity</Text>
          {data.schools.map((school) => (
            <View key={school._id} style={styles.card}>
              <View style={styles.top}>
                <Text style={styles.schoolName}>{school.name}</Text>
                <Text style={[styles.status, school.adminStatus === "active" ? styles.active : school.adminStatus === "disabled" ? styles.disabledStatus : styles.inactive]}>{statusLabel[school.adminStatus]}</Text>
              </View>
              <Text style={styles.slug}>{school.slug ? `${school.slug}.edutrack.cloud` : "Portal slug not configured"}</Text>
              <View style={styles.stats}>
                <Text style={styles.stat}>Students: {school.activeStudents}/{school.totalStudents} active</Text>
                <Text style={styles.stat}>Plan: {school.plan ?? "Not set"}</Text>
              </View>
              <Text style={styles.meta}>Subscription: {school.subscriptionStatus ?? school.billingStatus ?? "Unknown"}</Text>
              <Text style={styles.meta}>Last admin login: {school.lastAdminLogin ? new Date(school.lastAdminLogin).toLocaleString() : "Never"}</Text>
              <View style={styles.admins}>
                <Text style={styles.adminTitle}>School administrators ({school.schoolAdmins.length})</Text>
                {school.schoolAdmins.map((admin) => (
                  <View key={admin._id} style={styles.adminRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.adminName}>{admin.name || "Administrator"}</Text>
                      <Text style={styles.meta}>{admin.email} · {admin.status.replaceAll("_", " ")}</Text>
                    </View>
                  </View>
                ))}
              </View>
              <Pressable onPress={() => router.push(`/(super-admin)/schools/${school._id}/admins` as never)} style={styles.manage}>
                <Text style={styles.manageText}>Manage school administrators</Text>
              </Pressable>
            </View>
          ))}
          {!data.schools.length && <View style={styles.card}><Text style={styles.schoolName}>No schools to monitor</Text></View>}
        </>
      )}
    </ScrollView>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return <View style={styles.metric}><Text style={styles.metricValue}>{value.toLocaleString()}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 18, paddingTop: 52, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 26, fontWeight: "900", marginTop: 18 },
  subtitle: { color: "#64748B", fontSize: 12, lineHeight: 19, marginTop: 6 },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 18 },
  metric: { width: "48%", flexGrow: 1, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 11, padding: 13 },
  metricValue: { color: "#0B6E99", fontSize: 21, fontWeight: "900" },
  metricLabel: { color: "#64748B", fontSize: 10, fontWeight: "700", marginTop: 4 },
  sectionTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900", marginTop: 22 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 14, marginTop: 11 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  schoolName: { color: "#1E293B", fontSize: 14, fontWeight: "900", flex: 1 },
  status: { borderRadius: 15, paddingHorizontal: 8, paddingVertical: 5, fontSize: 9, fontWeight: "900", overflow: "hidden" },
  active: { color: "#166534", backgroundColor: "#DCFCE7" },
  inactive: { color: "#92400E", backgroundColor: "#FEF3C7" },
  disabledStatus: { color: "#991B1B", backgroundColor: "#FEE2E2" },
  slug: { color: "#0B6E99", fontSize: 11, fontWeight: "800", marginTop: 7 },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 10 },
  stat: { color: "#475569", fontSize: 10, fontWeight: "800" },
  meta: { color: "#64748B", fontSize: 10, marginTop: 5 },
  admins: { borderTopWidth: 1, borderTopColor: "#EDF2F6", marginTop: 12, paddingTop: 10 },
  adminTitle: { color: "#1E293B", fontSize: 11, fontWeight: "900" },
  adminRow: { paddingVertical: 7 },
  adminName: { color: "#334155", fontSize: 11, fontWeight: "800" },
  manage: { backgroundColor: "#DFF2FA", borderRadius: 9, padding: 11, alignItems: "center", marginTop: 10 },
  manageText: { color: "#075985", fontSize: 10, fontWeight: "900" },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
