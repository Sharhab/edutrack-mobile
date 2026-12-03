import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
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

type Subscription = {
  _id: string;
  school?: { _id?: string; name?: string; slug?: string } | string;
  schoolName?: string;
  plan?: string;
  status?: string;
  billingCycle?: string;
  amount?: number;
  startsAt?: string;
  expiresAt?: string;
  currentPeriodEnd?: string;
  nextBillingDate?: string;
  notes?: string;
};

type Form = {
  plan: "starter" | "growth" | "premium";
  status: "trial" | "active" | "expired" | "pending" | "cancelled" | "past_due" | "suspended";
  billingCycle: "monthly" | "quarterly" | "yearly";
  amount: string;
  startsAt: string;
  expiresAt: string;
  notes: string;
};

const dateOnly = (value?: string) => value ? new Date(value).toISOString().slice(0, 10) : "";

export function SuperAdminSubscriptionsScreen() {
  const { user } = useAuth();
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Subscription | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Form>({
    plan: "starter", status: "pending", billingCycle: "monthly",
    amount: "10000", startsAt: "", expiresAt: "", notes: "",
  });

  const load = useCallback(async (manual = false) => {
    if (!user?.id) return;
    manual ? setRefreshing(true) : setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      setSubscriptions(await apiRequest<Subscription[]>("/super-admin/billing/subscriptions", { token }));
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

  function openEdit(item: Subscription) {
    setSelected(item);
    setForm({
      plan: (["starter", "growth", "premium"].includes(String(item.plan)) ? item.plan : "starter") as Form["plan"],
      status: (["trial", "active", "expired", "pending", "cancelled", "past_due", "suspended"].includes(String(item.status)) ? item.status : "pending") as Form["status"],
      billingCycle: (["monthly", "quarterly", "yearly"].includes(String(item.billingCycle)) ? item.billingCycle : "monthly") as Form["billingCycle"],
      amount: String(item.amount ?? ""),
      startsAt: dateOnly(item.startsAt),
      expiresAt: dateOnly(item.expiresAt ?? item.currentPeriodEnd ?? item.nextBillingDate),
      notes: String(item.notes ?? ""),
    });
    setError("");
  }

  async function saveSubscription() {
    if (!selected) return;
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter a valid positive subscription amount.");
      return;
    }
    if ((form.status === "active" || form.status === "trial") && !form.expiresAt) {
      setError("An active or trial subscription requires a future expiry date.");
      return;
    }
    setSaving(true); setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(`/super-admin/billing/subscriptions/${selected._id}`, {
        method: "PUT", token,
        body: {
          plan: form.plan, status: form.status, billingCycle: form.billingCycle, amount,
          startsAt: form.startsAt ? new Date(`${form.startsAt}T00:00:00.000Z`).toISOString() : null,
          expiresAt: form.expiresAt ? new Date(`${form.expiresAt}T23:59:59.000Z`).toISOString() : null,
          notes: form.notes,
        },
      });
      setSelected(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update subscription.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
    >
      <Text style={styles.brand}>EduTrack · Super Admin</Text>
      <Text style={styles.title}>Subscriptions</Text>
      <Text style={styles.subtitle}>Monitor school plans, billing cycles and renewal dates. Update subscription records with audited server-side validation.</Text>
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
          {!!(item.nextBillingDate || item.currentPeriodEnd || item.expiresAt) && <Text style={styles.date}>Renewal / expiry: {new Date(String(item.expiresAt ?? item.nextBillingDate ?? item.currentPeriodEnd)).toLocaleDateString()}</Text>}
          <Pressable onPress={() => openEdit(item)} style={styles.manage}><Text style={styles.manageText}>Manage subscription</Text></Pressable>
        </View>
      ))}
      {!loading && !subscriptions.length && !error && <View style={styles.card}><Text style={styles.school}>No subscriptions found.</Text></View>}

      <Modal visible={Boolean(selected)} animationType="slide" onRequestClose={() => setSelected(null)}>
        <ScrollView style={styles.modal} contentContainerStyle={styles.modalContent}>
          <Text style={styles.brand}>EduTrack · Super Admin</Text>
          <Text style={styles.title}>Update subscription</Text>
          <Text style={styles.subtitle}>{selected ? schoolName(selected) : ""}</Text>
          {!!error && <Text style={styles.error}>{error}</Text>}
          <Text style={styles.label}>Plan</Text>
          <View style={styles.choices}>{(["starter", "growth", "premium"] as const).map((v) => <Pressable key={v} onPress={() => setForm((s) => ({ ...s, plan: v }))}><Text style={[styles.choice, form.plan === v && styles.choiceActive]}>{v}</Text></Pressable>)}</View>
          <Text style={styles.label}>Billing cycle</Text>
          <View style={styles.choices}>{(["monthly", "quarterly", "yearly"] as const).map((v) => <Pressable key={v} onPress={() => setForm((s) => ({ ...s, billingCycle: v }))}><Text style={[styles.choice, form.billingCycle === v && styles.choiceActive]}>{v}</Text></Pressable>)}</View>
          <Text style={styles.label}>Status</Text>
          <View style={styles.choices}>{(["trial", "active", "pending", "past_due", "expired", "cancelled", "suspended"] as const).map((v) => <Pressable key={v} onPress={() => setForm((s) => ({ ...s, status: v }))}><Text style={[styles.choice, form.status === v && styles.choiceActive]}>{v.replace("_", " ")}</Text></Pressable>)}</View>
          <Text style={styles.label}>Amount (₦)</Text>
          <TextInput value={form.amount} onChangeText={(v) => setForm((s) => ({ ...s, amount: v }))} style={styles.input} keyboardType="decimal-pad" />
          <Text style={styles.label}>Start date (YYYY-MM-DD)</Text>
          <TextInput value={form.startsAt} onChangeText={(v) => setForm((s) => ({ ...s, startsAt: v }))} style={styles.input} placeholder="2026-12-01" />
          <Text style={styles.label}>Expiry date (YYYY-MM-DD)</Text>
          <TextInput value={form.expiresAt} onChangeText={(v) => setForm((s) => ({ ...s, expiresAt: v }))} style={styles.input} placeholder="2027-12-01" />
          <Text style={styles.label}>Notes</Text>
          <TextInput value={form.notes} onChangeText={(v) => setForm((s) => ({ ...s, notes: v }))} style={styles.input} multiline />
          <Text style={styles.hint}>The server verifies date ranges, plan status and school subscription synchronization. Updating a subscription can change the school's access state.</Text>
          <Pressable disabled={saving} onPress={() => void saveSubscription()} style={[styles.save, saving && styles.disabled]}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>Save subscription</Text>}
          </Pressable>
          <Pressable onPress={() => setSelected(null)} style={styles.cancel}><Text style={styles.cancelText}>Cancel</Text></Pressable>
        </ScrollView>
      </Modal>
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
  manage: { backgroundColor: "#DFF2FA", borderRadius: 9, padding: 11, alignItems: "center", marginTop: 12 },
  manageText: { color: "#075985", fontSize: 11, fontWeight: "900" },
  modal: { flex: 1, backgroundColor: "#F3F7FB" },
  modalContent: { padding: 20, paddingTop: 60, paddingBottom: 45 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 16, marginBottom: 7 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9, fontSize: 10, fontWeight: "800", textTransform: "capitalize" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 12, color: "#1E293B", fontSize: 13 },
  hint: { color: "#829AB1", fontSize: 11, lineHeight: 17, marginTop: 12 },
  save: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 15, alignItems: "center", marginTop: 22 },
  saveText: { color: "#FFFFFF", fontWeight: "900" },
  cancel: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 11, padding: 14, alignItems: "center", marginTop: 10 },
  cancelText: { color: "#475569", fontWeight: "800" },
  disabled: { opacity: 0.55 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
