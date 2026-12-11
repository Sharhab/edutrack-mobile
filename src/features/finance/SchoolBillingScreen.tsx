import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Linking from "expo-linking";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";
import { offlineRepository } from "@/database/offlineRepository";

type Subscription = {
  plan?: string;
  billingCycle?: string;
  subscriptionStatus?: string;
  billingStatus?: string;
  onboardingStatus?: string;
  isActive?: boolean;
  isTrial?: boolean;
  daysLeft?: number | null;
  trialStartAt?: string | null;
  trialEndsAt?: string | null;
  subscriptionStartedAt?: string | null;
  subscriptionExpiresAt?: string | null;
};
type TimelineItem = {
  type: "payment" | "subscription" | "invoice";
  data: {
    _id: string;
    amount?: number;
    plan?: string;
    status?: string;
    reference?: string;
    invoiceNumber?: string;
    billingCycle?: string;
    dueDate?: string | null;
    createdAt: string;
    paidAt?: string | null;
  };
};
type BillingHistory = {
  timeline?: TimelineItem[];
  summary?: { totalPayments?: number; totalSubscriptions?: number; totalInvoices?: number };
};
type BillingSnapshot = { subscription: Subscription | null; history: BillingHistory };

function money(value?: number) {
  return value == null ? "—" : `₦${Number(value).toLocaleString("en-NG")}`;
}
function date(value?: string | null) {
  if (!value) return "Not available";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "Not available" : parsed.toLocaleDateString();
}
function label(value?: string) {
  return (value || "unknown").replace(/_/g, " ");
}
function Metric({ label: title, value }: { label: string; value: string | number }) {
  return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{title}</Text></View>;
}

export function SchoolBillingScreen() {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<BillingSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  const [selectedPlan, setSelectedPlan] = useState<"starter" | "growth" | "premium">("starter");
  const [billingCycle, setBillingCycle] = useState<"monthly" | "quarterly" | "yearly">("monthly");
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const scope = useMemo(() => ({ accountId: user?.id ?? "", schoolId: user?.schoolId }), [user?.id, user?.schoolId]);

  const load = useCallback(async (manual = false) => {
    if (!user?.id) return;
    if (manual) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [subscription, history] = await Promise.all([
        apiRequest<Subscription>("/billing/current", { token }),
        apiRequest<BillingHistory>("/billing/history", { token }),
      ]);
      const next = { subscription, history };
      if (["starter", "growth", "premium"].includes(String(subscription?.plan || "").toLowerCase())) {
        setSelectedPlan(String(subscription?.plan).toLowerCase() as "starter" | "growth" | "premium");
      }
      if (["monthly", "quarterly", "yearly"].includes(String(subscription?.billingCycle || "").toLowerCase())) {
        setBillingCycle(String(subscription?.billingCycle).toLowerCase() as "monthly" | "quarterly" | "yearly");
      }
      setSnapshot(next);
      setOffline(false);
      await offlineRepository.putCache(scope, "school-billing", "overview", next, 5 * 60 * 1000);
    } catch (caught) {
      const cached = await offlineRepository.getCache<BillingSnapshot>(scope, "school-billing", "overview", { allowStale: true }).catch(() => null);
      if (cached) {
        setSnapshot(cached.value);
        setOffline(true);
      } else {
        setError(caught instanceof Error ? caught.message : "Unable to load billing information.");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id, scope]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setNow(Date.now()); }, []);

  const pricing = {
    monthly: { starter: 10000, growth: 25000, premium: 50000 },
    quarterly: { starter: 27000, growth: 67500, premium: 135000 },
    yearly: { starter: 96000, growth: 240000, premium: 480000 },
  };
  const planRank = { starter: 1, growth: 2, premium: 3 };
  const sub = snapshot?.subscription;
  const history = snapshot?.history;
  const timeline = history?.timeline ?? [];
  const status = label(sub?.subscriptionStatus);
  const expiry = sub?.isTrial ? sub?.trialEndsAt : sub?.subscriptionExpiresAt;
  const activePaid = sub?.subscriptionStatus === "active" && sub?.isActive === true &&
    sub?.isTrial !== true && !!sub?.subscriptionExpiresAt &&
    now !== null && new Date(sub.subscriptionExpiresAt).getTime() > now;
  const currentPlan = (sub?.plan || "starter").toLowerCase() as keyof typeof planRank;
  const downgrade = activePaid && planRank[selectedPlan] < (planRank[currentPlan] || 1);
  const upgrade = activePaid && planRank[selectedPlan] > (planRank[currentPlan] || 1);
  const selectedPrice = pricing[billingCycle][selectedPlan];

  async function startCheckout() {
    if (checkoutLoading || downgrade) return;
    setCheckoutLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const callbackUrl = Linking.createURL("subscription-payment-return");
      const endpoint = upgrade ? "/billing/upgrade" : "/billing/paystack/initialize";
      const result = await apiRequest<{ authorizationUrl?: string }>(endpoint, {
        method: "POST",
        token,
        body: { plan: selectedPlan, billingCycle, callbackUrl },
      });
      if (!result.authorizationUrl) throw new Error("EduTrack did not return a secure checkout link.");
      await Linking.openURL(result.authorizationUrl);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to start subscription checkout.");
    } finally {
      setCheckoutLoading(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Billing & subscription</Text>
      <Text style={styles.subtitle}>Review your school&apos;s plan, access status, expiry and payment history.</Text>
      {offline && <Text style={styles.offline}>Offline · showing saved billing information</Text>}
      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading && !snapshot ? <ActivityIndicator size="large" color="#0B6E99" style={{ marginTop: 35 }} /> : snapshot && (
        <>
          <View style={styles.hero}>
            <Text style={styles.eyebrow}>CURRENT SUBSCRIPTION</Text>
            <Text style={styles.plan}>{label(sub?.plan)}</Text>
            <View style={styles.pills}>
              <Text style={styles.pill}>{label(sub?.billingCycle)}</Text>
              <Text style={[styles.pill, sub?.isActive ? styles.active : styles.inactive]}>{status}</Text>
            </View>
            <Text style={styles.heroNote}>{sub?.isTrial
              ? sub?.daysLeft == null ? "Trial end date unavailable" : sub.daysLeft === 0 ? "Trial ends today or has ended" : `Trial ends in ${sub.daysLeft} day(s)`
              : sub?.subscriptionStatus === "active" ? `Subscription expires ${date(expiry)}` : "A current paid subscription is not confirmed."}</Text>
          </View>
          <View style={styles.metrics}>
            <Metric label="Current plan" value={label(sub?.plan)} />
            <Metric label="Subscription status" value={status} />
            <Metric label="Days remaining" value={sub?.daysLeft == null ? "—" : sub.daysLeft} />
            <Metric label="Billing cycle" value={label(sub?.billingCycle)} />
            <Metric label="Payment records" value={history?.summary?.totalPayments ?? 0} />
            <Metric label="Subscription records" value={history?.summary?.totalSubscriptions ?? 0} />
            <Metric label="Invoices" value={history?.summary?.totalInvoices ?? 0} />
          </View>
          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>Choose a plan or renew</Text>
            <Text style={styles.meta}>Subscription payments are separate from student school-fee payments.</Text>
            <View style={styles.choiceRow}>
              {(["monthly", "quarterly", "yearly"] as const).map((cycle) => (
                <Pressable key={cycle} onPress={() => setBillingCycle(cycle)} style={[styles.choice, billingCycle === cycle && styles.choiceSelected]}>
                  <Text style={[styles.choiceText, billingCycle === cycle && styles.choiceTextSelected]}>{cycle}</Text>
                  {cycle === "quarterly" && <Text style={styles.choiceHint}>Save 10%</Text>}
                  {cycle === "yearly" && <Text style={styles.choiceHint}>Save 20%</Text>}
                </Pressable>
              ))}
            </View>
            {(["starter", "growth", "premium"] as const).map((plan) => {
              const lower = activePaid && planRank[plan] < (planRank[currentPlan] || 1);
              return (
                <Pressable key={plan} disabled={lower || checkoutLoading} onPress={() => setSelectedPlan(plan)} style={[styles.planChoice, selectedPlan === plan && styles.planSelected, lower && styles.planDisabled]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.planChoiceTitle}>{plan.toUpperCase()}{sub?.plan === plan ? " · CURRENT" : ""}</Text>
                    <Text style={styles.meta}>{plan === "starter" ? "For small schools" : plan === "growth" ? "For growing schools" : "Advanced school management"}</Text>
                  </View>
                  <Text style={styles.amount}>₦{pricing[billingCycle][plan].toLocaleString("en-NG")}</Text>
                </Pressable>
              );
            })}
            {downgrade && <Text style={styles.error}>Downgrading an active paid subscription is unavailable. Contact support for assistance.</Text>}
            <Text style={styles.orderTotal}>Total: ₦{selectedPrice.toLocaleString("en-NG")} / {billingCycle}</Text>
            <Pressable disabled={checkoutLoading || downgrade} onPress={() => void startCheckout()} style={[styles.checkoutButton, (checkoutLoading || downgrade) && styles.buttonDisabled]}>
              <Text style={styles.checkoutText}>{checkoutLoading ? "Opening secure checkout…" : upgrade ? "Upgrade plan with Paystack" : "Renew / continue with Paystack"}</Text>
            </Pressable>
            <Text style={styles.meta}>Your plan changes only after EduTrack verifies successful payment with Paystack.</Text>
          </View>
          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>Subscription details</Text>
            <Detail label="Billing status" value={label(sub?.billingStatus)} />
            <Detail label="Started" value={date(sub?.subscriptionStartedAt)} />
            <Detail label={sub?.isTrial ? "Trial ends" : "Expires"} value={date(expiry)} />
            {sub?.isTrial && <Detail label="Trial started" value={date(sub?.trialStartAt)} />}
            <Detail label="School access" value={sub?.isActive ? "Active" : "Restricted"} />
            <Detail label="Onboarding" value={label(sub?.onboardingStatus)} />
          </View>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Billing timeline</Text>
            <Pressable onPress={() => void load(true)}><Text style={styles.refresh}>Refresh</Text></Pressable>
          </View>
          {timeline.length === 0 ? <View style={styles.empty}><Text style={styles.emptyTitle}>No billing history yet</Text><Text style={styles.meta}>Payments, subscriptions and invoices will appear here.</Text></View> : timeline.map((item) => (
            <View key={`${item.type}:${item.data._id}`} style={styles.historyCard}>
              <View style={styles.historyTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.historyTitle}>{item.type === "subscription" ? `Subscription${item.data.plan ? ` — ${label(item.data.plan)}` : ""}` : item.type === "payment" ? "Subscription payment" : "Invoice"}</Text>
                  <Text style={styles.meta}>Created: {date(item.data.createdAt)}</Text>
                </View>
                <Text style={styles.amount}>{money(item.data.amount)}</Text>
              </View>
              {!!item.data.paidAt && <Text style={styles.meta}>Paid: {date(item.data.paidAt)}</Text>}
              {!!item.data.reference && <Text style={styles.meta}>Reference: {item.data.reference}</Text>}
              {!!item.data.invoiceNumber && <Text style={styles.meta}>Invoice: {item.data.invoiceNumber}</Text>}
              {!!item.data.dueDate && <Text style={styles.meta}>Due: {date(item.data.dueDate)}</Text>}
              <Text style={styles.status}>{label(item.data.status || item.type)}</Text>
            </View>
          ))}
          <Text style={styles.notice}>Billing information is read-only here. Payment confirmation and subscription activation remain controlled by EduTrack&apos;s verified Paystack backend.</Text>
        </>
      )}
    </ScrollView>
  );
}

function Detail({ label: title, value }: { label: string; value: string }) {
  return <View style={styles.detail}><Text style={styles.detailLabel}>{title}</Text><Text style={styles.detailValue}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  offline: { color: "#8A4B08", backgroundColor: "#FFF2D8", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  hero: { backgroundColor: "#075985", borderRadius: 17, padding: 20, marginTop: 22 },
  eyebrow: { color: "#BAE6FD", fontSize: 10, fontWeight: "900", letterSpacing: 1.2 },
  plan: { color: "#FFFFFF", fontSize: 30, fontWeight: "900", marginTop: 9, textTransform: "capitalize" },
  pills: { flexDirection: "row", gap: 8, marginTop: 12 },
  pill: { color: "#FFFFFF", backgroundColor: "#FFFFFF26", borderRadius: 20, paddingHorizontal: 11, paddingVertical: 6, fontSize: 10, overflow: "hidden", textTransform: "capitalize" },
  active: { backgroundColor: "#166534" },
  inactive: { backgroundColor: "#92400E" },
  heroNote: { color: "#E0F2FE", fontSize: 12, marginTop: 17 },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  metric: { flexGrow: 1, minWidth: "46%", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 13 },
  metricValue: { color: "#0B6E99", fontSize: 21, fontWeight: "900" },
  metricLabel: { color: "#64748B", fontSize: 10, fontWeight: "700", marginTop: 5 },
  panel: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 15, marginTop: 17 },
  sectionTitle: { color: "#142B3A", fontSize: 15, fontWeight: "900" },
  choiceRow: { flexDirection: "row", gap: 7, marginTop: 14 },
  choice: { flex: 1, borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, padding: 9, alignItems: "center" },
  choiceSelected: { backgroundColor: "#0B6E99", borderColor: "#0B6E99" },
  choiceText: { color: "#334155", fontSize: 10, fontWeight: "800", textTransform: "capitalize" },
  choiceTextSelected: { color: "#FFFFFF" },
  choiceHint: { color: "#0B6E99", fontSize: 8, marginTop: 3 },
  planChoice: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 10, padding: 12, marginTop: 9 },
  planSelected: { borderColor: "#0B6E99", backgroundColor: "#EAF6FB" },
  planDisabled: { opacity: 0.4 },
  planChoiceTitle: { color: "#142B3A", fontSize: 12, fontWeight: "900" },
  orderTotal: { color: "#0B6E99", fontSize: 17, fontWeight: "900", marginTop: 16 },
  checkoutButton: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 15, alignItems: "center", marginTop: 12 },
  checkoutText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  buttonDisabled: { opacity: 0.45 },
  detail: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#EEF2F6" },
  detailLabel: { color: "#64748B", fontSize: 11 },
  detailValue: { color: "#1E293B", fontSize: 11, fontWeight: "800", textTransform: "capitalize", flexShrink: 1, textAlign: "right" },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 25, marginBottom: 10 },
  refresh: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  historyCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginBottom: 8 },
  historyTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  historyTitle: { color: "#1E293B", fontSize: 12, fontWeight: "900", textTransform: "capitalize" },
  amount: { color: "#0B6E99", fontSize: 13, fontWeight: "900" },
  meta: { color: "#94A3B8", fontSize: 10, marginTop: 6 },
  status: { color: "#475569", fontSize: 10, fontWeight: "800", marginTop: 8, textTransform: "capitalize" },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 18 },
  emptyTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  notice: { color: "#64748B", backgroundColor: "#E8EEF4", borderRadius: 10, padding: 12, fontSize: 10, lineHeight: 16, marginTop: 18 },
});
