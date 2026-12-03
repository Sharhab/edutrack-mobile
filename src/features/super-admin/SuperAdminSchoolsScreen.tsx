import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type Tenant = {
  _id: string;
  name: string;
  slug?: string;
  email?: string;
  isActive?: boolean;
  plan?: string;
  subscriptionStatus?: string;
  billingStatus?: string;
  subscriptionExpiresAt?: string;
};

export function SuperAdminSchoolsScreen() {
  const { user } = useAuth();
  const [schools, setSchools] = useState<Tenant[]>([]);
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
      const result = await apiRequest<Tenant[]>("/super-admin/tenants", { token });
      setSchools(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load schools.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  const active = schools.filter((school) => school.isActive).length;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
    >
      <Text style={styles.brand}>EduTrack · Super Admin</Text>
      <Text style={styles.title}>Schools and tenants</Text>
      <Text style={styles.subtitle}>Monitor registered school portals and their platform status.</Text>
      <View style={styles.summary}>
        <View style={styles.summaryCard}><Text style={styles.number}>{schools.length}</Text><Text style={styles.summaryLabel}>Total schools</Text></View>
        <View style={styles.summaryCard}><Text style={styles.number}>{active}</Text><Text style={styles.summaryLabel}>Active schools</Text></View>
        <View style={styles.summaryCard}><Text style={styles.number}>{schools.length - active}</Text><Text style={styles.summaryLabel}>Inactive schools</Text></View>
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : schools.map((school) => (
        <View key={school._id} style={styles.card}>
          <View style={styles.cardTop}>
            <Text style={styles.schoolName}>{school.name}</Text>
            <Text style={[styles.status, school.isActive ? styles.active : styles.inactive]}>{school.isActive ? "Active" : "Inactive"}</Text>
          </View>
          <Text style={styles.slug}>{school.slug ? `${school.slug}.edutrack.cloud` : "Portal slug not set"}</Text>
          {!!school.email && <Text style={styles.meta}>{school.email}</Text>}
          <View style={styles.details}>
            <Text style={styles.detail}>{String(school.plan ?? "No plan")}</Text>
            <Text style={styles.detail}>{String(school.subscriptionStatus ?? school.billingStatus ?? "Status unavailable")}</Text>
          </View>
          {!!school.subscriptionExpiresAt && (
            <Text style={styles.meta}>Subscription expires {new Date(school.subscriptionExpiresAt).toLocaleDateString()}</Text>
          )}
        </View>
      ))}
      {!loading && !schools.length && !error && <View style={styles.card}><Text style={styles.schoolName}>No schools found</Text></View>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  summary: { flexDirection: "row", gap: 8, marginTop: 20 },
  summaryCard: { flex: 1, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 12 },
  number: { color: "#0B6E99", fontSize: 22, fontWeight: "900" },
  summaryLabel: { color: "#64748B", fontSize: 10, marginTop: 5, fontWeight: "700" },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 14, padding: 15, marginTop: 12 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  schoolName: { color: "#1E293B", fontSize: 14, fontWeight: "900", flex: 1 },
  status: { overflow: "hidden", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6, fontSize: 10, fontWeight: "900", marginLeft: 8 },
  active: { color: "#166534", backgroundColor: "#DCFCE7" },
  inactive: { color: "#991B1B", backgroundColor: "#FEE2E2" },
  slug: { color: "#0B6E99", fontSize: 12, fontWeight: "700", marginTop: 8 },
  meta: { color: "#94A3B8", fontSize: 11, marginTop: 6 },
  details: { flexDirection: "row", gap: 8, marginTop: 12 },
  detail: { color: "#475569", backgroundColor: "#F1F5F9", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6, fontSize: 10, textTransform: "capitalize" },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", padding: 10, borderRadius: 9, marginTop: 14, fontSize: 12 },
});
