import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Linking from "expo-linking";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";
import { offlineRepository } from "@/database/offlineRepository";
import { formatNaira, type BillingCycle } from "@/utils/enrolmentPricing";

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
type EnrolmentQuote = { supported?: boolean; customPricingRequired?: boolean; amount?: number; minStudents?: number; maxStudents?: number; studentCount?: number; reason?: string };
type BillingSnapshot = { subscription: Subscription | null; history: BillingHistory; pricingQuotes?: Partial<Record<BillingCycle, EnrolmentQuote>>; studentPlan?: { studentCount?: number; currentPlan?: string; planLimit?: number | null; requiredPlan?: string | null; needsPlanUpgrade?: boolean } };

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
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("monthly");
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const scope = useMemo(() => ({ accountId: user?.id ?? "", schoolId: user?.schoolId }), [user?.id, user?.schoolId]);

  const load = useCallback(async (manual = false) => {
    if (!user?.id) return;
    if (manual) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      // Current billing is the authoritative source for status, active-student
      // count and all three pricing quotes. History is supplementary and must
      // not hide a valid subscription quote when its endpoint is temporarily down.
      const subscription = await apiRequest<Subscription>("/billing/current", { token });
      let history: BillingHistory = { timeline: [], summary: {} };
      try {
        history = await apiRequest<BillingHistory>("/billing/history", { token });
      } catch {
        // Keep the live subscription and checkout available; show an empty
        // timeline until the user refreshes successfully.
      }
      const pricingQuotes = (subscription as Subscription & { pricingQuotes?: BillingSnapshot["pricingQuotes"] }).pricingQuotes;
      const studentPlan = (subscription as Subscription & { studentPlan?: BillingSnapshot["studentPlan"] }).studentPlan;
      const next = { subscription, history, pricingQuotes, studentPlan };
      const currentCycle = String(subscription?.billingCycle || "").toLowerCase();
      if (["monthly", "termly", "annually"].includes(currentCycle)) setBillingCycle(currentCycle as BillingCycle);
      else if (currentCycle === "quarterly") setBillingCycle("termly");
      else if (currentCycle === "yearly") setBillingCycle("annually");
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

  const sub = snapshot?.subscription;
  const history = snapshot?.history;
  const timeline = history?.timeline ?? [];
  const status = label(sub?.subscriptionStatus);
  const expiry = sub?.isTrial ? sub?.trialEndsAt : sub?.subscriptionExpiresAt;
  const quote = snapshot?.pricingQuotes?.[billingCycle];
  const studentCount = snapshot?.studentPlan?.studentCount ?? quote?.studentCount ?? 0;

  async function startCheckout() {
    if (checkoutLoading || offline || quote?.customPricingRequired || quote?.supported !== true || quote?.amount == null) return;
    setCheckoutLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const callbackUrl = Linking.createURL("subscription-payment-return");
      const result = await apiRequest<{ authorizationUrl?: string }>("/billing/paystack/initialize", {
        method: "POST",
        token,
        body: { plan: sub?.plan || "starter", billingCycle, callbackUrl },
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
            <Text style={styles.meta}>Subscription payments are separate from student school-fee payments. Pricing is based on your active student enrolment.</Text>
            <View style={styles.studentCountCard}>
              <Text style={styles.studentCountValue}>{studentCount.toLocaleString("en-NG")}</Text>
              <Text style={styles.meta}>Active students used for pricing</Text>
              {snapshot?.studentPlan?.needsPlanUpgrade && <Text style={styles.meta}>Your current legacy plan may need review; pricing remains enrolment-based.</Text>}
            </View>
            <View style={styles.choiceRow}>
              {(["monthly", "termly", "annually"] as const).map((cycle) => (
                <Pressable key={cycle} onPress={() => setBillingCycle(cycle)} style={[styles.choice, billingCycle === cycle && styles.choiceSelected]}>
                  <Text style={[styles.choiceText, billingCycle === cycle && styles.choiceTextSelected]}>{cycle}</Text>
                  {cycle === "annually" && <Text style={styles.choiceHint}>Save 10%</Text>}
                </Pressable>
              ))}
            </View>
            {quote?.customPricingRequired ? (
              <Text style={styles.error}>More than 2,000 students requires a custom EduTrack quote. Contact support to arrange pricing.</Text>
            ) : quote?.amount != null ? (
              <>
                <Text style={styles.meta}>Applicable enrolment tier: {quote.minStudents?.toLocaleString("en-NG")}–{quote.maxStudents?.toLocaleString("en-NG")} students</Text>
                <Text style={styles.orderTotal}>Total: {formatNaira(quote.amount)} / {billingCycle}</Text>
                {billingCycle === "annually" && <Text style={styles.meta}>Annual billing includes a 10% discount.</Text>}
              </>
            ) : <Text style={styles.error}>A valid student count is not available. Refresh billing or contact support before payment.</Text>}
            <Pressable disabled={checkoutLoading || offline || quote?.customPricingRequired || quote?.amount == null || quote?.supported !== true} onPress={() => void startCheckout()} style={[styles.checkoutButton, (checkoutLoading || offline || quote?.customPricingRequired || quote?.amount == null || quote?.supported !== true) && styles.buttonDisabled]}>
              <Text style={styles.checkoutText}>{checkoutLoading ? "Opening secure checkout…" : offline ? "Connect to the internet to pay" : "Renew / continue with Paystack"}</Text>
            </Pressable>
            <Text style={styles.meta}>The backend recalculates the amount from the current student roster and confirms payment with Paystack.</Text>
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
  studentCountCard: { backgroundColor: "#EFF8FC", borderRadius: 10, padding: 13, marginTop: 12 },
  studentCountValue: { color: "#075985", fontSize: 24, fontWeight: "900" },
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
