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

type Subscription = {
  _id: string;
  school?: { name?: string; slug?: string } | string;
  schoolName?: string;
  plan?: string;
  status?: string;
  billingCycle?: string;
  amount?: number;
  currentPeriodEnd?: string;
  nextBillingDate?: string;
};

export function SuperAdminSubscriptionsScreen() {
  const { user } = useAuth();
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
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
      const result = await apiRequest<Subscription[]>("/super-admin/billing/subscriptions", { token });
      setSubscriptions(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load subscriptions.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  const active = subscriptions.filter((item) => item.status === "active").length;
  const schoolName = (item: Subscription) =>
    typeof item.school === "object" ? item.school?.name || item.schoolName || "School" : item.schoolName || item.school || "School";

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
    >
      <Text style={styles.brand}>EduTrack · Super Admin</Text>
      <Text style={styles.title}>Subscriptions</Text>
      <Text style={styles.subtitle}>Monitor school plans, billing cycles and renewal dates.</Text>
      <View style={styles.summary}>
        <View style={styles.metric}><Text style={styles.metricValue}>{subscriptions.length}</Text><Text style={styles.metricLabel}>Total subscriptions</Text></View>
        <View style={styles.metric}><Text style={styles.metricValue}>{active}</Text><Text style={styles.metricLabel}>Active</Text></View>
        <View style={styles.metric}><Text style={styles.metricValue}>{subscriptions.length - active}</Text><Text style={styles.metricLabel}>Other statuses</Text></View>
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : subscriptions.map((item) => (
        <View key={item._id} style={styles.card}>
          <View style={styles.cardTop}>
            <Text style={styles.school}>{schoolName(item)}</Text>
            <Text style={[styles.status, item.status === "active" ? styles.active : styles.other]}>{item.status || "unknown"}</Text>
          </View>
          <Text style={styles.plan}>{item.plan || "Plan unavailable"} · {item.billingCycle || "Billing cycle unavailable"}</Text>
          {typeof item.amount === "number" && <Text style={styles.amount}>₦{item.amount.toLocaleString("en-NG")}</Text>}
          {!!(item.nextBillingDate || item.currentPeriodEnd) && (
            <Text style={styles.date}>Next renewal: {new Date(item.nextBillingDate || item.currentPeriodEnd as string).toLocaleDateString()}</Text>
          )}
        </View>
      ))}
      {!loading && !subscriptions.length && !error && <View style={styles.card}><Text style={styles.school}>No subscriptions found.</Text></View>}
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
  metric: { flex: 1, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 11, padding: 11 },
  metricValue: { color: "#0B6E99", fontSize: 20, fontWeight: "900" },
  metricLabel: { color: "#64748B", fontSize: 9, marginTop: 5, fontWeight: "700" },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 15, marginTop: 11 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  school: { color: "#1E293B", fontSize: 13, fontWeight: "900", flex: 1 },
  status: { textTransform: "capitalize", borderRadius: 8, overflow: "hidden", paddingHorizontal: 9, paddingVertical: 6, fontSize: 10, fontWeight: "900", marginLeft: 8 },
  active: { color: "#166534", backgroundColor: "#DCFCE7" },
  other: { color: "#92400E", backgroundColor: "#FEF3C7" },
  plan: { color: "#475569", fontSize: 11, marginTop: 8, textTransform: "capitalize" },
  amount: { color: "#0B6E99", fontSize: 16, fontWeight: "900", marginTop: 7 },
  date: { color: "#94A3B8", fontSize: 10, marginTop: 7 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
