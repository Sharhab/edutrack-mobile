import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "expo-router";
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";
import { offlineRepository } from "@/database/offlineRepository";

type AcademicOption = { _id: string; name: string; isCurrent?: boolean; sessionId?: string | { _id: string } };
type ReportQuote = { billingPeriodId: string; studentCount: number; amount: number; currency: string; paymentTiming: "pay_now" | "end_of_term"; dueDate?: string | null; status: string; invoiceNumber: string };
type ReportCheckout = { authorizationUrl: string; reference: string; amount: number; billingPeriodId: string };
type Subscription = {
  billingMode?: string;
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
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<BillingSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  const [sessions, setSessions] = useState<AcademicOption[]>([]);
  const [terms, setTerms] = useState<AcademicOption[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [termId, setTermId] = useState("");
  const [paymentTiming, setPaymentTiming] = useState<"pay_now" | "end_of_term">("pay_now");
  const [reportQuote, setReportQuote] = useState<ReportQuote | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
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
      if (subscription.billingMode === "report_card_termly") {
        const [sessionResponse, termResponse] = await Promise.all([apiRequest<unknown>("/sessions", { token }), apiRequest<unknown>("/terms", { token })]);
        const rows = <T,>(value: unknown, key: string): T[] => { if (Array.isArray(value)) return value as T[]; if (value && typeof value === "object") { const obj = value as Record<string, unknown>; if (Array.isArray(obj[key])) return obj[key] as T[]; if (obj.data && typeof obj.data === "object" && Array.isArray((obj.data as Record<string, unknown>)[key])) return (obj.data as Record<string, unknown>)[key] as T[]; } return []; };
        const ss = rows<AcademicOption>(sessionResponse, "sessions"); const tt = rows<AcademicOption>(termResponse, "terms");
        setSessions(ss); setTerms(tt);
        const currentSession = ss.find(x => x.isCurrent) || ss[0];
        const sessionKey = currentSession?._id || "";
        const belongs = (x: AcademicOption) => !x.sessionId || (typeof x.sessionId === "string" ? x.sessionId : x.sessionId._id) === sessionKey;
        const currentTerm = tt.find(x => x.isCurrent && belongs(x)) || tt.find(belongs);
        setSessionId(sessionKey); setTermId(currentTerm?._id || ""); setReportQuote(null);
      }
      let history: BillingHistory = { timeline: [], summary: {} };
      try {
        history = await apiRequest<BillingHistory>("/billing/history", { token });
      } catch {
        // Keep the live subscription and checkout available; show an empty
        // timeline until the user refreshes successfully.
      }
      const next = { subscription, history };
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
  const reportCardOnly = sub?.billingMode === "report_card_termly";
  const termsForSession = terms.filter(x => !x.sessionId || (typeof x.sessionId === "string" ? x.sessionId : x.sessionId._id) === sessionId);
  async function prepareReportQuote(timing = paymentTiming) {
    if (!sessionId || !termId) { setError("Select an academic session and term first."); return; }
    setReportBusy(true); setError("");
    try {
      const token = await sessionStorage.getToken(); if (!token) throw new Error("Please sign in again.");
      const quote = await apiRequest<ReportQuote>("/billing/report-cards/quote", { method: "POST", token, body: { sessionId, termId, paymentTiming: timing } });
      setReportQuote(quote);
    } catch (e) { setReportQuote(null); setError(e instanceof Error ? e.message : "Unable to prepare the report-card invoice."); }
    finally { setReportBusy(false); }
  }
  async function startReportPayment() {
    if (!reportQuote?.billingPeriodId) { await prepareReportQuote(); return; }
    setReportBusy(true); setError("");
    try {
      const token = await sessionStorage.getToken(); if (!token) throw new Error("Please sign in again.");
      const checkout = await apiRequest<ReportCheckout>("/billing/report-cards/paystack/initialize", { method: "POST", token, body: { billingPeriodId: reportQuote.billingPeriodId, callbackUrl: "edutrack://report-card-payment-return" } });
      if (!checkout.authorizationUrl || !checkout.reference) throw new Error("Paystack checkout was not returned.");
      await Linking.openURL(checkout.authorizationUrl);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to start report-card payment."); }
    finally { setReportBusy(false); }
  }
  const expiry = sub?.isTrial ? sub?.trialEndsAt : sub?.subscriptionExpiresAt;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>{reportCardOnly ? "Report-card term billing" : "Billing & subscription"}</Text>
      <Text style={styles.subtitle}>{reportCardOnly ? "Prepare your report-card invoice for the selected academic term. School-fee payments remain separate." : "Review your school&apos;s plan, access status, expiry and payment history."}</Text>
      {offline && <Text style={styles.offline}>Offline · showing saved billing information</Text>}
      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading && !snapshot ? <ActivityIndicator size="large" color="#0B6E99" style={{ marginTop: 35 }} /> : snapshot && (
        <>
          {reportCardOnly ? (
            <View style={styles.panel}>
              <Text style={styles.sectionTitle}>Term report-card invoice</Text>
              <Text style={styles.meta}>Select the academic session and term to prepare your report-card invoice.</Text>
              <Text style={styles.detailLabel}>Academic session</Text>
              <View style={styles.chips}>{sessions.map(x => <Pressable key={x._id} onPress={() => { setSessionId(x._id); const t = terms.find(y => y.isCurrent && (!y.sessionId || (typeof y.sessionId === "string" ? y.sessionId : y.sessionId._id) === x._id)) || terms.find(y => !y.sessionId || (typeof y.sessionId === "string" ? y.sessionId : y.sessionId._id) === x._id); setTermId(t?._id || ""); setReportQuote(null); }}><Text style={[styles.chip, sessionId === x._id && styles.chipActive]}>{x.name}</Text></Pressable>)}</View>
              <Text style={styles.detailLabel}>Term</Text>
              <View style={styles.chips}>{termsForSession.map(x => <Pressable key={x._id} onPress={() => { setTermId(x._id); setReportQuote(null); }}><Text style={[styles.chip, termId === x._id && styles.chipActive]}>{x.name}</Text></Pressable>)}</View>
              <Text style={styles.detailLabel}>Payment timing</Text>
              <View style={styles.chips}>
                <Pressable onPress={() => { setPaymentTiming("pay_now"); setReportQuote(null); }}><Text style={[styles.chip, paymentTiming === "pay_now" && styles.chipActive]}>Pay Now</Text></Pressable>
                <Pressable onPress={() => { setPaymentTiming("end_of_term"); setReportQuote(null); }}><Text style={[styles.chip, paymentTiming === "end_of_term" && styles.chipActive]}>Pay at End of Term</Text></Pressable>
              </View>
              {reportQuote ? <View style={styles.quoteCard}><Text style={styles.quoteTitle}>Invoice {reportQuote.invoiceNumber}</Text><Text style={styles.quoteAmount}>{money(reportQuote.amount)}</Text><Detail label="Students billed" value={String(reportQuote.studentCount)} /><Detail label="Payment timing" value={reportQuote.paymentTiming === "end_of_term" ? "Pay at End of Term" : "Pay Now"} /><Detail label="Due date" value={date(reportQuote.dueDate)} /><Detail label="Invoice status" value={label(reportQuote.status)} /></View> : <Text style={styles.meta}>Your term fee is calculated from the active student enrolment. The server confirms the final amount.</Text>}
              <Pressable disabled={reportBusy || !sessionId || !termId} onPress={() => void prepareReportQuote()} style={[styles.checkoutButton, (reportBusy || !sessionId || !termId) && styles.buttonDisabled]}><Text style={styles.checkoutText}>{reportBusy ? "Please wait…" : "Prepare term invoice"}</Text></Pressable>
              {reportQuote && !["paid", "waived"].includes(reportQuote.status) && <Pressable disabled={reportBusy} onPress={() => void startReportPayment()} style={[styles.checkoutButton, styles.payButton, reportBusy && styles.buttonDisabled]}><Text style={styles.checkoutText}>Continue to Paystack</Text></Pressable>}
              <Text style={styles.notice}>A free sample report card is available per term. Full class report-card generation is unlocked after payment is confirmed. Pay at End of Term requires the term closing date to be set.</Text>
            </View>
          ) : <>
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
          <Pressable onPress={() => router.push("/(admin)/billing/upgrade" as never)} style={styles.upgradeLink}>
            <View style={{ flex: 1 }}>
              <Text style={styles.upgradeTitle}>{sub?.subscriptionStatus === "active" ? "Renew or change subscription" : "Choose a subscription"}</Text>
              <Text style={styles.meta}>View your active student count, select monthly, termly or annual billing, and continue to secure payment.</Text>
            </View>
            <Text style={styles.upgradeArrow}>›</Text>
          </Pressable>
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
          </>}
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
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10, marginBottom: 12 },
  chip: { color: "#475569", backgroundColor: "#F8FAFC", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9, fontSize: 11, fontWeight: "800" },
  chipActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  quoteCard: { backgroundColor: "#EFF8FC", borderRadius: 10, padding: 12, marginTop: 14 },
  quoteTitle: { color: "#334155", fontSize: 11, fontWeight: "800" },
  quoteAmount: { color: "#075985", fontSize: 25, fontWeight: "900", marginVertical: 8 },
  payButton: { backgroundColor: "#166534" },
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
  upgradeLink: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#B9DCEB", borderRadius: 13, padding: 16, marginTop: 17 },
  upgradeTitle: { color: "#075985", fontSize: 14, fontWeight: "900" },
  upgradeArrow: { color: "#0B6E99", fontSize: 28, fontWeight: "700" },
});
