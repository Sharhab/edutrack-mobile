import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Pressable,
  TextInput,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type Tenant = { _id: string; name: string; slug?: string };
type Plan = "starter" | "growth" | "premium";
type Cycle = "monthly" | "termly" | "annually" | "quarterly" | "yearly";
type Status = "trial" | "active" | "expired" | "pending" | "cancelled" | "past_due";

type Subscription = {
  _id: string;
  schoolId?: { _id?: string; name?: string; slug?: string } | string;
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
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [editingId, setEditingId] = useState("");
  const [schoolId, setSchoolId] = useState("");
  const [plan, setPlan] = useState<Plan>("starter");
  const [billingCycle, setBillingCycle] = useState<Cycle>("monthly");
  const [status, setStatus] = useState<Status>("active");
  const [amount, setAmount] = useState("10000");
  const [saving, setSaving] = useState(false);
  const [formMessage, setFormMessage] = useState("");

  const load = useCallback(async (manual = false) => {
    if (!user?.id) return;
    if (manual) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [result, schoolRows] = await Promise.all([
        apiRequest<Subscription[]>("/super-admin/billing/subscriptions", { token }),
        apiRequest<Tenant[]>("/super-admin/tenants", { token }),
      ]);
      setSubscriptions(result);
      setTenants(schoolRows);
      setSchoolId((current) => current || schoolRows[0]?._id || "");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load subscriptions.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  const active = subscriptions.filter((item) => item.status === "active").length;

  function beginEdit(item: Subscription) {
    setEditingId(item._id);
    setSchoolId(typeof item.schoolId === "object" ? item.schoolId?._id || "" : item.schoolId || "");
    setPlan((item.plan as Plan) || "starter");
    setBillingCycle((item.billingCycle as Cycle) || "monthly");
    setStatus((item.status as Status) || "pending");
    setAmount(String(item.amount ?? 10000));
    setFormMessage("");
  }

  async function saveSubscription() {
    setError("");
    setFormMessage("");
    const numericAmount = Number(amount);
    if (!editingId && !schoolId) {
      setError("Select a school for the new subscription.");
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Enter a valid subscription amount.");
      return;
    }
    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const body = { plan, amount: numericAmount, billingCycle, status };
      if (editingId) {
        await apiRequest(`/super-admin/billing/subscriptions/${encodeURIComponent(editingId)}`, {
          method: "PUT",
          token,
          body,
        });
      } else {
        await apiRequest("/super-admin/billing/subscriptions", {
          method: "POST",
          token,
          body: { ...body, schoolId },
        });
      }
      setFormMessage(editingId ? "Subscription updated." : "Subscription created.");
      setEditingId("");
      await load(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save subscription.");
    } finally {
      setSaving(false);
    }
  }
  const schoolName = (item: Subscription) =>
    typeof item.schoolId === "object" ? item.schoolId?.name || item.schoolName || "School" : item.schoolName || item.schoolId || "School";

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
      {!!formMessage && <Text style={styles.formMessage}>{formMessage}</Text>}

      <View style={styles.formCard}>
        <Text style={styles.formTitle}>{editingId ? "Edit subscription" : "Create subscription"}</Text>
        {!editingId && (
          <>
            <Text style={styles.formLabel}>School</Text>
            <View style={styles.choices}>
              {tenants.map((tenant) => (
                <Pressable key={tenant._id} onPress={() => setSchoolId(tenant._id)}>
                  <Text style={[styles.choice, schoolId === tenant._id && styles.choiceActive]}>{tenant.name}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
        <Text style={styles.formLabel}>Plan</Text>
        <View style={styles.choices}>
          {(["starter", "growth", "premium"] as Plan[]).map((item) => (
            <Pressable key={item} onPress={() => setPlan(item)}><Text style={[styles.choice, plan === item && styles.choiceActive]}>{item}</Text></Pressable>
          ))}
        </View>
        <Text style={styles.formLabel}>Billing cycle</Text>
        <View style={styles.choices}>
          {(["monthly", "termly", "annually"] as Cycle[]).map((item) => (
            <Pressable key={item} onPress={() => setBillingCycle(item)}><Text style={[styles.choice, billingCycle === item && styles.choiceActive]}>{item}</Text></Pressable>
          ))}
          {billingCycle === "quarterly" || billingCycle === "yearly" ? (
            <Pressable onPress={() => setBillingCycle(billingCycle)}>
              <Text style={[styles.choice, styles.choiceActive]}>{billingCycle} (legacy)</Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.formLabel}>Status</Text>
        <View style={styles.choices}>
          {(["trial", "active", "pending", "past_due", "expired", "cancelled"] as Status[]).map((item) => (
            <Pressable key={item} onPress={() => setStatus(item)}><Text style={[styles.choice, status === item && styles.choiceActive]}>{item.replace("_", " ")}</Text></Pressable>
          ))}
        </View>
        <Text style={styles.formLabel}>Amount (NGN)</Text>
        <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" style={styles.amountInput} />
        <View style={styles.formActions}>
          <Pressable disabled={saving} onPress={() => void saveSubscription()} style={[styles.saveButton, saving && styles.disabled]}>
            <Text style={styles.saveText}>{saving ? "Saving…" : editingId ? "Update subscription" : "Create subscription"}</Text>
          </Pressable>
          {editingId ? <Pressable onPress={() => setEditingId("")} style={styles.cancelButton}><Text style={styles.cancelText}>Cancel</Text></Pressable> : null}
        </View>
      </View>

      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : subscriptions.map((item) => (
        <View key={item._id} style={styles.card}>
          <View style={styles.cardTop}>
            <Text style={styles.school}>{schoolName(item)}</Text>
            <Text style={[styles.status, item.status === "active" ? styles.active : styles.other]}>{item.status || "unknown"}</Text>
          </View>
          <Text style={styles.plan}>{item.plan || "Plan unavailable"} · {item.billingCycle || "Billing cycle unavailable"}</Text>
          {typeof item.amount === "number" && <Text style={styles.amount}>₦{item.amount.toLocaleString("en-NG")}</Text>}
          {!!(item.nextBillingDate || item.currentPeriodEnd) && (
            <Text style={styles.date}>Next renewal: {new Date(String(item.nextBillingDate ?? item.currentPeriodEnd)).toLocaleDateString()}</Text>
          )}
          <Pressable onPress={() => beginEdit(item)} style={styles.editButton}>
            <Text style={styles.editText}>Edit subscription</Text>
          </Pressable>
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
  formCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 15, marginTop: 18 },
  formTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900" },
  formLabel: { color: "#475569", fontSize: 11, fontWeight: "800", marginTop: 12, marginBottom: 7 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  choice: { color: "#475569", backgroundColor: "#F1F5F9", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7, fontSize: 10, fontWeight: "800", textTransform: "capitalize" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA" },
  amountInput: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B" },
  formActions: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 13 },
  saveButton: { backgroundColor: "#0B6E99", borderRadius: 9, paddingHorizontal: 13, paddingVertical: 10 },
  saveText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  cancelButton: { paddingHorizontal: 10, paddingVertical: 10 },
  cancelText: { color: "#64748B", fontSize: 11, fontWeight: "800" },
  editButton: { alignSelf: "flex-start", backgroundColor: "#E6F4FA", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, marginTop: 12 },
  editText: { color: "#075985", fontSize: 10, fontWeight: "900" },
  formMessage: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 12, fontSize: 12 },
  disabled: { opacity: 0.5 },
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
