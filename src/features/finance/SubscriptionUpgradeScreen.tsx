import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";
import { formatNaira, type BillingCycle } from "@/utils/enrolmentPricing";

type Quote = { supported?: boolean; customPricingRequired?: boolean; amount?: number; minStudents?: number; maxStudents?: number; studentCount?: number; reason?: string };
type Billing = {
  plan?: string;
  billingCycle?: string;
  subscriptionStatus?: string;
  pricingQuotes?: Partial<Record<BillingCycle, Quote>>;
  studentPlan?: { studentCount?: number };
};

export function SubscriptionUpgradeScreen() {
  const router = useRouter();
  const [billing, setBilling] = useState<Billing | null>(null);
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const current = await apiRequest<Billing>("/billing/current", { token, bypassCache: true });
      setBilling(current);
      const currentCycle = String(current.billingCycle || "").toLowerCase();
      if (["monthly", "termly", "annually"].includes(currentCycle)) setCycle(currentCycle as BillingCycle);
      else if (currentCycle === "quarterly") setCycle("termly");
      else if (currentCycle === "yearly") setCycle("annually");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load current student enrolment and subscription pricing.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const quote = billing?.pricingQuotes?.[cycle];
  const studentCount = billing?.studentPlan?.studentCount ?? quote?.studentCount ?? 0;
  const amount = quote?.supported === true && typeof quote.amount === "number" ? quote.amount : null;

  async function checkout() {
    if (paying || loading || amount == null || quote?.customPricingRequired) return;
    setPaying(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const callbackUrl = Linking.createURL("subscription-payment-return");
      const result = await apiRequest<{ authorizationUrl?: string }>("/billing/paystack/initialize", {
        method: "POST",
        token,
        body: { plan: billing?.plan || "starter", billingCycle: cycle, callbackUrl },
      });
      if (!result.authorizationUrl) throw new Error("EduTrack did not return a secure checkout link.");
      await Linking.openURL(result.authorizationUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to start subscription payment.");
    } finally {
      setPaying(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Pressable onPress={() => router.back()}><Text style={styles.back}>‹ Back to billing</Text></Pressable>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Renew or change subscription</Text>
      <Text style={styles.subtitle}>Your subscription is priced using the number of active students currently enrolled in your school, just like the web portal.</Text>
      {loading ? <ActivityIndicator size="large" color="#0B6E99" style={{ marginTop: 30 }} /> : (
        <>
          {!!error && <Text style={styles.error}>{error}</Text>}
          <View style={styles.card}>
            <Text style={styles.label}>Active students counted</Text>
            <Text style={styles.count}>{studentCount.toLocaleString("en-NG")}</Text>
            <Text style={styles.meta}>The backend checks the live student roster again before creating the payment.</Text>
            <Text style={[styles.label, { marginTop: 22 }]}>Select billing period</Text>
            <View style={styles.cycles}>
              {(["monthly", "termly", "annually"] as const).map((item) => (
                <Pressable key={item} onPress={() => setCycle(item)} style={[styles.cycle, cycle === item && styles.cycleSelected]}>
                  <Text style={[styles.cycleText, cycle === item && styles.cycleTextSelected]}>{item}</Text>
                  {item === "annually" && <Text style={[styles.discount, cycle === item && styles.cycleTextSelected]}>10% discount</Text>}
                </Pressable>
              ))}
            </View>
            <View style={styles.total}>
              <Text style={styles.label}>Subscription total</Text>
              {quote?.customPricingRequired ? (
                <Text style={styles.custom}>More than 2,000 students requires a custom quote. Please contact EduTrack support.</Text>
              ) : amount != null ? (
                <>
                  <Text style={styles.amount}>{formatNaira(amount)} <Text style={styles.per}>/ {cycle}</Text></Text>
                  <Text style={styles.meta}>Enrolment tier: {quote?.minStudents?.toLocaleString("en-NG")}–{quote?.maxStudents?.toLocaleString("en-NG")} students</Text>
                  {cycle === "annually" && <Text style={styles.meta}>Annual billing includes a 10% discount.</Text>}
                </>
              ) : <Text style={styles.custom}>{quote?.reason || "A valid student count is not available. Refresh or contact support before payment."}</Text>}
            </View>
            <Pressable disabled={paying || amount == null || quote?.supported !== true} onPress={() => void checkout()} style={[styles.pay, (paying || amount == null || quote?.supported !== true) && styles.disabled]}>
              <Text style={styles.payText}>{paying ? "Opening secure checkout…" : "Continue to Paystack"}</Text>
            </Pressable>
            <Text style={styles.meta}>Payment and subscription activation are confirmed by the EduTrack backend after Paystack verification. This is separate from student fee payments.</Text>
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  back: { color: "#0B6E99", fontSize: 13, fontWeight: "800", marginBottom: 22 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 25, fontWeight: "900", marginTop: 18 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 7 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 11, marginTop: 15, fontSize: 12 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 16, padding: 17, marginTop: 22 },
  label: { color: "#64748B", fontSize: 11, fontWeight: "800" },
  count: { color: "#075985", fontSize: 32, fontWeight: "900", marginTop: 5 },
  meta: { color: "#64748B", fontSize: 10, lineHeight: 16, marginTop: 7 },
  cycles: { flexDirection: "row", gap: 7, marginTop: 10 },
  cycle: { flex: 1, borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingVertical: 12, alignItems: "center" },
  cycleSelected: { backgroundColor: "#0B6E99", borderColor: "#0B6E99" },
  cycleText: { color: "#334155", fontSize: 10, fontWeight: "900", textTransform: "capitalize" },
  cycleTextSelected: { color: "#FFFFFF" },
  discount: { color: "#0B6E99", fontSize: 8, marginTop: 4 },
  total: { borderTopWidth: 1, borderTopColor: "#E2EAF0", marginTop: 22, paddingTop: 17 },
  amount: { color: "#0B6E99", fontSize: 25, fontWeight: "900", marginTop: 7 },
  per: { color: "#64748B", fontSize: 11, fontWeight: "600" },
  custom: { color: "#92400E", fontSize: 12, lineHeight: 18, marginTop: 8 },
  pay: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 15, alignItems: "center", marginTop: 20 },
  payText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  disabled: { opacity: 0.45 },
});
