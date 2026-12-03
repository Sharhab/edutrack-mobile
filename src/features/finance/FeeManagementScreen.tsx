import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type Row = Record<string, unknown> & { _id: string };
type Tab = "plans" | "invoices" | "payments";

function nameOf(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const row = value as Record<string, unknown>;
  return String(row.name ?? [row.firstName, row.lastName].filter(Boolean).join(" ") ?? "");
}
function money(value: unknown) {
  const amount = Number(value ?? 0);
  return `₦${Number.isFinite(amount) ? amount.toLocaleString("en-NG", { maximumFractionDigits: 2 }) : "0"}`;
}

export function FeeManagementScreen() {
  const [tab, setTab] = useState<Tab>("plans");
  const [plans, setPlans] = useState<Row[]>([]);
  const [invoices, setInvoices] = useState<Row[]>([]);
  const [payments, setPayments] = useState<Row[]>([]);
  const [fees, setFees] = useState<Row[]>([]);
  const [classes, setClasses] = useState<Row[]>([]);
  const [sessions, setSessions] = useState<Row[]>([]);
  const [terms, setTerms] = useState<Row[]>([]);
  const [classId, setClassId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [termId, setTermId] = useState("");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [paymentMode, setPaymentMode] = useState<"full_only" | "flexible_partial" | "fixed_installment">("full_only");
  const [minimumPayment, setMinimumPayment] = useState("");
  const [installment, setInstallment] = useState("");
  const [busyId, setBusyId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const getToken = useCallback(async () => {
    const token = await sessionStorage.getToken();
    if (!token) throw new Error("Please sign in again.");
    return token;
  }, []);

  const loadBase = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const token = await getToken();
      const [planRows, classRows, sessionRows] = await Promise.all([
        apiRequest<Row[]>("/finance/fees/plans", { token }),
        apiRequest<Row[]>("/classes", { token }),
        apiRequest<Row[]>("/sessions", { token }),
      ]);
      setPlans(planRows); setClasses(classRows); setSessions(sessionRows);
      const currentSession = sessionRows.find((row) => row.isCurrent) ?? sessionRows[0];
      if (!sessionId && currentSession?._id) setSessionId(currentSession._id);
      if (!classId && classRows[0]?._id) setClassId(classRows[0]._id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load fee plans."); }
    finally { setLoading(false); }
  }, [getToken, sessionId, classId]);

  const loadTerms = useCallback(async () => {
    if (!sessionId) { setTerms([]); return; }
    try {
      const token = await getToken();
      const rows = await apiRequest<Row[]>(`/terms?sessionId=${encodeURIComponent(sessionId)}`, { token });
      setTerms(rows);
      const current = rows.find((row) => row.isCurrent) ?? rows[0];
      if (!termId && current?._id) setTermId(current._id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load terms."); }
  }, [getToken, sessionId, termId]);

  const loadInvoices = useCallback(async () => {
    try {
      const token = await getToken();
      const [invoiceRows, feeRows] = await Promise.all([
        apiRequest<Row[]>("/finance/fees/invoices", { token }),
        apiRequest<Row[]>("/finance/fees/student-fees", { token }),
      ]);
      setInvoices(invoiceRows); setFees(feeRows);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load invoices."); }
  }, [getToken]);

  const loadPayments = useCallback(async () => {
    try {
      const token = await getToken();
      setPayments(await apiRequest<Row[]>("/finance/fees/payments", { token }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load payments."); }
  }, [getToken]);

  useEffect(() => { void loadBase(); }, [loadBase]);
  useEffect(() => { void loadTerms(); }, [loadTerms]);
  useEffect(() => { if (tab === "invoices") void loadInvoices(); if (tab === "payments") void loadPayments(); }, [tab, loadInvoices, loadPayments]);

  async function createPlan() {
    const numericAmount = Number(amount);
    if (title.trim().length < 2 || !classId || !sessionId || !termId || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Enter a fee title, valid amount, class, session and term.");
      return;
    }
    setBusyId("create"); setError(""); setMessage("");
    try {
      const token = await getToken();
      await apiRequest("/finance/fees/plans", {
        method: "POST", token,
        body: {
          title: title.trim(), amount: numericAmount, classId, sessionId, termId, description: description.trim(),
          paymentPolicy: {
            mode: paymentMode,
            minimumPaymentAmount: paymentMode === "flexible_partial" ? Number(minimumPayment) : null,
            installmentAmount: paymentMode === "fixed_installment" ? Number(installment) : null,
          },
        },
      });
      setTitle(""); setAmount(""); setDescription(""); setMinimumPayment(""); setInstallment("");
      setMessage("Fee plan created. Assign it to the selected class to create student balances and invoices.");
      await loadBase();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to create fee plan."); }
    finally { setBusyId(""); }
  }

  async function assignPlan(plan: Row) {
    const planClass = (plan.classId && typeof plan.classId === "object" ? (plan.classId as Record<string, unknown>)._id : plan.classId) as string | undefined;
    if (!planClass) { setError("This fee plan has no class assignment."); return; }
    setBusyId(plan._id); setError(""); setMessage("");
    try {
      const token = await getToken();
      const result = await apiRequest<Record<string, unknown>>("/finance/fees/assign-class", {
        method: "POST", token, body: { classId: String(planClass), feePlanId: plan._id },
      });
      const summary = result.summary as Record<string, unknown> | undefined;
      setMessage(`Fee assignment complete. Assigned: ${summary?.assigned ?? 0}, already assigned: ${summary?.alreadyAssigned ?? 0}, failed: ${summary?.failed ?? 0}.`);
      await loadInvoices();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to assign fee plan."); }
    finally { setBusyId(""); }
  }

  async function recordManualPayment(fee: Row) {
    const student = fee.studentId as Record<string, unknown> | undefined;
    const studentId = String(student?._id ?? fee.studentId ?? "");
    const balance = Number(fee.balance ?? 0);
    if (!studentId || !fee._id || balance <= 0) { setError("This fee record cannot receive a payment."); return; }
    setBusyId(String(fee._id)); setError(""); setMessage("");
    try {
      const token = await getToken();
      await apiRequest("/finance/fees/payments/manual", {
        method: "POST", token,
        body: { studentId, studentFeeId: fee._id, amount: balance, method: "cash" },
      });
      setMessage(`Recorded cash payment of ${money(balance)}.`);
      await Promise.all([loadInvoices(), loadPayments()]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to record manual payment."); }
    finally { setBusyId(""); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>School finance</Text>
      <Text style={styles.subtitle}>Manage fee plans, student invoices and payment records. Payment actions require an active connection.</Text>
      <View style={styles.tabs}>
        {(["plans", "invoices", "payments"] as Tab[]).map((value) => <Pressable key={value} onPress={() => { setTab(value); setError(""); setMessage(""); }}><Text style={[styles.tab, tab === value && styles.tabActive]}>{value[0].toUpperCase() + value.slice(1)}</Text></Pressable>)}
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : (
        <>
          {tab === "plans" && (
            <>
              <View style={styles.panel}>
                <Text style={styles.sectionTitle}>Create fee plan</Text>
                <Text style={styles.label}>Fee title</Text>
                <TextInput value={title} onChangeText={setTitle} style={styles.input} placeholder="e.g. First Term Tuition" />
                <Text style={styles.label}>Amount (₦)</Text>
                <TextInput value={amount} onChangeText={setAmount} style={styles.input} keyboardType="decimal-pad" placeholder="e.g. 25000" />
                <Text style={styles.label}>Description</Text>
                <TextInput value={description} onChangeText={setDescription} style={styles.input} placeholder="Optional details" />
                <Text style={styles.label}>Class</Text>
                <View style={styles.chips}>{classes.map((row) => <Pressable key={row._id} onPress={() => setClassId(row._id)}><Text style={[styles.chip, classId === row._id && styles.chipActive]}>{String(row.name)}</Text></Pressable>)}</View>
                <Text style={styles.label}>Academic session</Text>
                <View style={styles.chips}>{sessions.map((row) => <Pressable key={row._id} onPress={() => setSessionId(row._id)}><Text style={[styles.chip, sessionId === row._id && styles.chipActive]}>{String(row.name)}</Text></Pressable>)}</View>
                <Text style={styles.label}>Academic term</Text>
                <View style={styles.chips}>{terms.map((row) => <Pressable key={row._id} onPress={() => setTermId(row._id)}><Text style={[styles.chip, termId === row._id && styles.chipActive]}>{String(row.name)}</Text></Pressable>)}</View>
                <Text style={styles.label}>Payment policy</Text>
                <View style={styles.chips}>{(["full_only", "flexible_partial", "fixed_installment"] as const).map((mode) => <Pressable key={mode} onPress={() => setPaymentMode(mode)}><Text style={[styles.chip, paymentMode === mode && styles.chipActive]}>{mode.replaceAll("_", " ")}</Text></Pressable>)}</View>
                {paymentMode === "flexible_partial" && <><Text style={styles.label}>Minimum partial payment (₦)</Text><TextInput value={minimumPayment} onChangeText={setMinimumPayment} style={styles.input} keyboardType="decimal-pad" /></>}
                {paymentMode === "fixed_installment" && <><Text style={styles.label}>Installment amount (₦)</Text><TextInput value={installment} onChangeText={setInstallment} style={styles.input} keyboardType="decimal-pad" /></>}
                <Pressable disabled={!!busyId} onPress={() => void createPlan()} style={styles.submit}><Text style={styles.submitText}>{busyId === "create" ? "Saving…" : "Create fee plan"}</Text></Pressable>
              </View>
              <Text style={styles.sectionTitle}>Existing fee plans ({plans.length})</Text>
              {plans.map((plan) => <View key={plan._id} style={styles.card}>
                <Text style={styles.cardTitle}>{String(plan.title ?? "Fee plan")}</Text>
                <Text style={styles.meta}>{money(plan.totalAmount ?? plan.amount)} · {nameOf(plan.classId)} · {nameOf(plan.sessionId)} · {nameOf(plan.termId)}</Text>
                <Pressable disabled={!!busyId} onPress={() => void assignPlan(plan)} style={styles.secondaryButton}><Text style={styles.secondaryText}>{busyId === plan._id ? "Assigning…" : "Assign to class & generate invoices"}</Text></Pressable>
              </View>)}
            </>
          )}
          {tab === "invoices" && (
            <>
              <Text style={styles.sectionTitle}>Student invoices ({invoices.length})</Text>
              {invoices.map((invoice) => {
                const student = invoice.studentId as Record<string, unknown> | undefined;
                return <View key={invoice._id} style={styles.card}>
                  <Text style={styles.cardTitle}>{String(invoice.title ?? "School fee")}</Text>
                  <Text style={styles.meta}>{[student?.firstName, student?.lastName, student?.admissionNumber].filter(Boolean).join(" · ")}</Text>
                  <View style={styles.row}><Text style={styles.meta}>Billed</Text><Text style={styles.value}>{money(invoice.totalAmount ?? invoice.totalAmount)}</Text></View>
                  <View style={styles.row}><Text style={styles.meta}>Paid</Text><Text style={styles.value}>{money(invoice.amountPaid)}</Text></View>
                  <View style={styles.row}><Text style={styles.meta}>Balance</Text><Text style={styles.value}>{money(invoice.balance)}</Text></View>
                  <Text style={styles.status}>{String(invoice.status ?? "unpaid")}</Text>
                </View>;
              })}
            </>
          )}
          {tab === "payments" && (
            <>
              <Text style={styles.sectionTitle}>Record cash payment</Text>
              {fees.filter((fee) => Number(fee.balance ?? 0) > 0).map((fee) => {
                const student = fee.studentId as Record<string, unknown> | undefined;
                return <View key={fee._id} style={styles.card}>
                  <Text style={styles.cardTitle}>{[student?.firstName, student?.lastName].filter(Boolean).join(" ") || "Student"}</Text>
                  <Text style={styles.meta}>{String(student?.admissionNumber ?? "")} · {String(fee.title ?? "School fee")}</Text>
                  <View style={styles.row}><Text style={styles.meta}>Outstanding</Text><Text style={styles.value}>{money(fee.balance)}</Text></View>
                  <Pressable disabled={!!busyId} onPress={() => void recordManualPayment(fee)} style={styles.secondaryButton}><Text style={styles.secondaryText}>{busyId === fee._id ? "Recording…" : "Record full balance as cash"}</Text></Pressable>
                </View>;
              })}
              <Text style={styles.sectionTitle}>Recent payment records ({payments.length})</Text>
              {payments.slice(0, 30).map((payment) => <View key={payment._id} style={styles.rowCard}>
                <Text style={styles.cardTitle}>{money(payment.amount)}</Text>
                <Text style={styles.meta}>{String(payment.method ?? "Payment")} · {String(payment.status ?? "pending")}</Text>
              </View>)}
            </>
          )}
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
  tabs: { flexDirection: "row", gap: 8, marginTop: 20, marginBottom: 10 },
  tab: { color: "#64748B", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingHorizontal: 13, paddingVertical: 10, fontSize: 11, fontWeight: "800" },
  tabActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  panel: { backgroundColor: "#FFFFFF", borderRadius: 14, borderWidth: 1, borderColor: "#E2EAF0", padding: 15, marginTop: 13, marginBottom: 20 },
  sectionTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900", marginTop: 16, marginBottom: 10 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 13, marginBottom: 6 },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 12, color: "#1E293B", fontSize: 13 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 5 },
  chip: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, fontSize: 10, fontWeight: "800" },
  chipActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  submit: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 18 },
  submitText: { color: "#FFFFFF", fontWeight: "900", fontSize: 12 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 8 },
  cardTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  meta: { color: "#64748B", fontSize: 11, marginTop: 5 },
  secondaryButton: { backgroundColor: "#DFF2FA", borderRadius: 9, padding: 11, alignItems: "center", marginTop: 12 },
  secondaryText: { color: "#075985", fontSize: 11, fontWeight: "900" },
  row: { flexDirection: "row", justifyContent: "space-between", marginTop: 9 },
  value: { color: "#1E293B", fontSize: 11, fontWeight: "900" },
  status: { color: "#0B6E99", fontSize: 10, fontWeight: "900", marginTop: 8, textTransform: "capitalize" },
  rowCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 10, padding: 13, marginTop: 8 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
