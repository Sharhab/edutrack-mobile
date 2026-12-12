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
import { offlineRepository } from "@/database/offlineRepository";

type Props = { role: "school_admin" | "parent" };
type FinanceData = Record<string, unknown> & {
  stats?: Record<string, unknown>;
  finance?: Record<string, unknown>;
  invoices?: Record<string, unknown>;
  children?: Array<Record<string, unknown>>;
  studentFees?: Array<Record<string, unknown>>;
  currentTermFinance?: Record<string, unknown>;
  currentSession?: string;
  currentTerm?: string;
};

function money(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount)
    ? `₦${amount.toLocaleString("en-NG", { maximumFractionDigits: 2 })}`
    : "₦0";
}

function Metric({ label, value }: { label: string; value: unknown }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{money(value)}</Text>
    </View>
  );
}

export function FinanceOverviewScreen({ role }: Props) {
  const { user } = useAuth();
  const [data, setData] = useState<FinanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (manual = false) => {
    if (!user?.id) return;
    if (manual) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const path = role === "parent" ? "/parent/dashboard" : "/dashboard/school-admin/finance";
      const result = await apiRequest<FinanceData>(path, { token });
      setData(result);
      setOffline(false);
      await offlineRepository.putCache(
        { accountId: user.id, schoolId: user.schoolId },
        "finance-overview",
        role,
        result,
        5 * 60 * 1000,
      );
    } catch (caught) {
      const cached = await offlineRepository.getCache<FinanceData>(
        { accountId: user.id, schoolId: user.schoolId },
        "finance-overview",
        role,
        { allowStale: true },
      ).catch(() => null);
      if (cached) {
        setData(cached.value);
        setOffline(true);
      } else {
        setError(caught instanceof Error ? caught.message : "Unable to load finance overview.");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [role, user?.id, user?.schoolId]);

  useEffect(() => { void load(); }, [load]);

  // The web dashboard returns school-admin finance figures inside stats.
  // Parent dashboards may return currentTermFinance or stats.
  const finance = role === "parent"
    ? (data?.currentTermFinance ?? data?.stats ?? {})
    : (data?.finance ?? data?.stats ?? {});
  const invoiceSummary = role === "school_admin"
    ? (data?.invoices ?? finance)
    : {};
  const children = data?.children ?? [];
  const fees = data?.studentFees ?? [];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
    >
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>{role === "parent" ? "School fees" : "Finance overview"}</Text>
      <Text style={styles.subtitle}>
        {data?.currentSession ? `${data.currentSession} · ${data.currentTerm || "Academic term"}` : "Current financial position"}
      </Text>
      {offline && <Text style={styles.offline}>Offline · showing saved finance information</Text>}
      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading && !data ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 35 }} /> : (
        <>
          <View style={styles.metrics}>
            <Metric label="Total billed" value={finance.totalBilled ?? finance.expected} />
            <Metric label="Total paid" value={finance.totalPaid ?? finance.revenue} />
            <Metric label="Outstanding" value={finance.totalOutstanding ?? finance.outstanding ?? finance.balance} />
          </View>

          {role === "parent" && children.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Children&apos;s fee balances</Text>
              {children.map((child, index) => {
                const current = child.currentTermFinance as Record<string, unknown> | undefined;
                const overall = child.finance as Record<string, unknown> | undefined;
                return (
                  <View key={String(child._id ?? index)} style={styles.card}>
                    <Text style={styles.childName}>
                      {[child.firstName, child.middleName, child.lastName].filter(Boolean).join(" ")}
                    </Text>
                    <Text style={styles.meta}>{String(child.className ?? "Class not assigned")} · {String(child.admissionNumber ?? "")}</Text>
                    <View style={styles.row}>
                      <Text style={styles.rowLabel}>Current-term outstanding</Text>
                      <Text style={styles.amount}>{money(current?.totalOutstanding ?? overall?.totalOutstanding)}</Text>
                    </View>
                    <View style={styles.row}>
                      <Text style={styles.rowLabel}>Current-term paid</Text>
                      <Text style={styles.amount}>{money(current?.totalPaid ?? overall?.totalPaid)}</Text>
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {role === "school_admin" && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Invoice summary</Text>
              <View style={styles.card}>
                <View style={styles.row}><Text style={styles.rowLabel}>Total invoices</Text><Text style={styles.amount}>{String(invoiceSummary.invoicesTotal ?? 0)}</Text></View>
                <View style={styles.row}><Text style={styles.rowLabel}>Paid invoices</Text><Text style={styles.amount}>{String(invoiceSummary.invoicesPaid ?? 0)}</Text></View>
                <View style={styles.row}><Text style={styles.rowLabel}>Pending invoices</Text><Text style={styles.amount}>{String(invoiceSummary.invoicesPending ?? 0)}</Text></View>
              </View>
            </View>
          )}

          {role === "parent" && fees.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Recent fee records</Text>
              {fees.slice(0, 8).map((fee, index) => (
                <View key={String(fee._id ?? index)} style={styles.card}>
                  <Text style={styles.childName}>{String(fee.title ?? fee.feeName ?? "School fee")}</Text>
                  <View style={styles.row}><Text style={styles.rowLabel}>Billed</Text><Text style={styles.amount}>{money(fee.totalAmount)}</Text></View>
                  <View style={styles.row}><Text style={styles.rowLabel}>Paid</Text><Text style={styles.amount}>{money(fee.amountPaid)}</Text></View>
                  <View style={styles.row}><Text style={styles.rowLabel}>Balance</Text><Text style={styles.amount}>{money(fee.balance)}</Text></View>
                </View>
              ))}
            </View>
          )}
          <Text style={styles.notice}>
            {role === "parent"
              ? "Online payments are verified by Paystack before EduTrack updates the invoice. Payment collection requires an internet connection."
              : "Financial totals follow the selected academic period. Payment collection and reconciliation remain online."}
          </Text>
        </>
      )}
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
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 9, marginTop: 22 },
  metric: { backgroundColor: "#FFFFFF", borderRadius: 13, borderWidth: 1, borderColor: "#E2EAF0", padding: 13, flexGrow: 1, width: "30%" },
  metricLabel: { color: "#64748B", fontSize: 10, fontWeight: "700" },
  metricValue: { color: "#0B6E99", fontSize: 16, fontWeight: "900", marginTop: 8 },
  section: { marginTop: 25 },
  sectionTitle: { color: "#142B3A", fontSize: 16, fontWeight: "900", marginBottom: 10 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 13, borderWidth: 1, borderColor: "#E2EAF0", padding: 15, marginBottom: 9 },
  childName: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  meta: { color: "#94A3B8", fontSize: 11, marginTop: 5 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 },
  rowLabel: { color: "#64748B", fontSize: 12 },
  amount: { color: "#1E293B", fontSize: 12, fontWeight: "900" },
  notice: { color: "#8A4B08", backgroundColor: "#FFF2D8", padding: 12, borderRadius: 10, marginTop: 20, fontSize: 11, lineHeight: 18 },
});
