import { useCallback, useEffect, useState } from "react";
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

type Tenant = { _id: string; name: string };
type Subscription = {
  _id: string;
  schoolId?: { _id?: string; name?: string } | string;
  plan?: string;
  status?: string;
};
type Payment = {
  _id: string;
  schoolId?: { name?: string } | string;
  amount: number;
  currency?: string;
  method?: string;
  reference?: string;
  status?: string;
  createdAt?: string;
};

export function SuperAdminPaymentsScreen() {
  const { user } = useAuth();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [schoolId, setSchoolId] = useState("");
  const [subscriptionId, setSubscriptionId] = useState("");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [method, setMethod] = useState<"manual" | "bank_transfer" | "cash">("manual");
  const [status, setStatus] = useState<"pending" | "success" | "failed">("success");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const getSubscriptionSchoolId = (item: Subscription) =>
    typeof item.schoolId === "object" ? item.schoolId?._id || "" : item.schoolId || "";

  const load = useCallback(async (manual = false) => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [schoolRows, subscriptionRows, paymentRows] = await Promise.all([
        apiRequest<Tenant[]>("/super-admin/tenants", { token }),
        apiRequest<Subscription[]>("/super-admin/billing/subscriptions", { token }),
        apiRequest<Payment[]>("/super-admin/billing/payments", { token }),
      ]);
      setTenants(schoolRows);
      setSubscriptions(subscriptionRows);
      setPayments(paymentRows);
      setSchoolId((current) => current || schoolRows[0]?._id || "");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load billing records.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  async function createPayment() {
    setError("");
    setMessage("");
    const numericAmount = Number(amount);
    if (!schoolId || !Number.isFinite(numericAmount) || numericAmount < 0) {
      setError("Select a school and enter a valid amount.");
      return;
    }
    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest("/super-admin/billing/payments", {
        method: "POST",
        token,
        body: {
          schoolId,
          subscriptionId: subscriptionId || null,
          amount: numericAmount,
          currency: "NGN",
          method,
          reference: reference.trim(),
          status,
        },
      });
      setAmount("");
      setReference("");
      setSubscriptionId("");
      setMessage("Manual payment record created.");
      await load(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to create payment record.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load(true)} />}
    >
      <Text style={styles.brand}>EduTrack · Super Admin</Text>
      <Text style={styles.title}>Subscription payments</Text>
      <Text style={styles.subtitle}>Review subscription receipts and record verified manual payments.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      <View style={styles.form}>
        <Text style={styles.sectionTitle}>Record manual payment</Text>
        <Text style={styles.label}>School</Text>
        <View style={styles.choices}>
          {tenants.map((tenant) => (
            <Pressable key={tenant._id} onPress={() => { setSchoolId(tenant._id); setSubscriptionId(""); }}>
              <Text style={[styles.choice, schoolId === tenant._id && styles.choiceActive]}>{tenant.name}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.label}>Subscription (optional)</Text>
        <View style={styles.choices}>
          {subscriptions.filter((item) => getSubscriptionSchoolId(item) === schoolId).map((item) => (
            <Pressable key={item._id} onPress={() => setSubscriptionId(item._id)}>
              <Text style={[styles.choice, subscriptionId === item._id && styles.choiceActive]}>{item.plan || "Subscription"} · {item.status || "unknown"}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.label}>Amount (NGN)</Text>
        <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" style={styles.input} placeholder="Amount" />
        <Text style={styles.label}>Payment method</Text>
        <View style={styles.choices}>
          {(["manual", "bank_transfer", "cash"] as const).map((item) => (
            <Pressable key={item} onPress={() => setMethod(item)}><Text style={[styles.choice, method === item && styles.choiceActive]}>{item.replace("_", " ")}</Text></Pressable>
          ))}
        </View>
        <Text style={styles.label}>Status</Text>
        <View style={styles.choices}>
          {(["pending", "success", "failed"] as const).map((item) => (
            <Pressable key={item} onPress={() => setStatus(item)}><Text style={[styles.choice, status === item && styles.choiceActive]}>{item}</Text></Pressable>
          ))}
        </View>
        <Text style={styles.label}>Reference (optional)</Text>
        <TextInput value={reference} onChangeText={setReference} style={styles.input} placeholder="Bank or receipt reference" />
        <Pressable disabled={saving} onPress={() => void createPayment()} style={[styles.submit, saving && styles.disabled]}>
          {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Save payment record</Text>}
        </Pressable>
      </View>

      <Text style={styles.sectionTitle}>Recent payments ({payments.length})</Text>
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 20 }} /> : payments.map((payment) => (
        <View key={payment._id} style={styles.card}>
          <View style={styles.cardTop}>
            <Text style={styles.school}>{typeof payment.schoolId === "object" ? payment.schoolId?.name || "School" : "School payment"}</Text>
            <Text style={[styles.status, payment.status === "success" ? styles.paid : styles.other]}>{payment.status || "unknown"}</Text>
          </View>
          <Text style={styles.amount}>{payment.currency || "NGN"} {payment.amount.toLocaleString("en-NG")}</Text>
          <Text style={styles.meta}>{payment.method || "Payment"} · {payment.reference || "No reference"}</Text>
          {!!payment.createdAt && <Text style={styles.meta}>{new Date(payment.createdAt).toLocaleString()}</Text>}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  form: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 15, marginTop: 18 },
  sectionTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900", marginTop: 20, marginBottom: 10 },
  label: { color: "#475569", fontSize: 11, fontWeight: "800", marginTop: 12, marginBottom: 7 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  choice: { color: "#475569", backgroundColor: "#F1F5F9", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7, fontSize: 10, fontWeight: "800", textTransform: "capitalize" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA" },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 12 },
  submit: { backgroundColor: "#0B6E99", borderRadius: 9, padding: 13, alignItems: "center", marginTop: 15 },
  submitText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 9 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  school: { color: "#1E293B", fontSize: 12, fontWeight: "900", flex: 1 },
  status: { textTransform: "capitalize", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, fontSize: 9, fontWeight: "900", overflow: "hidden" },
  paid: { color: "#166534", backgroundColor: "#DCFCE7" },
  other: { color: "#92400E", backgroundColor: "#FEF3C7" },
  amount: { color: "#0B6E99", fontSize: 16, fontWeight: "900", marginTop: 8 },
  meta: { color: "#94A3B8", fontSize: 10, marginTop: 5 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
