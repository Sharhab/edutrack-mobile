import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { apiRequest } from "@/api/client";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";
import { API_BASE_URL } from "@/api/config";

type Child = { _id: string; firstName?: string; middleName?: string; lastName?: string; admissionNumber?: string };
type Receipt = {
  _id: string;
  paymentId?: string;
  receiptNumber?: string;
  amount?: number;
  amountPaid?: number;
  method?: string;
  status?: string;
  reference?: string;
  title?: string;
  session?: string;
  term?: string;
  createdAt?: string;
  studentId?: { firstName?: string; middleName?: string; lastName?: string; admissionNumber?: string };
};
type Invoice = {
  _id: string;
  studentFeeId?: string;
  invoiceNumber?: string;
  title?: string;
  amount?: number;
  totalAmount?: number;
  amountPaid?: number;
  balanceAmount?: number;
  balance?: number;
  paymentStatus?: string;
  status?: string;
  dueDate?: string;
  createdAt?: string;
};
type StudentFeeAccount = {
  _id: string;
  title?: string;
  totalAmount?: number;
  amountPaid?: number;
  balance?: number;
  status?: string;
  session?: string;
  term?: string;
  dueDate?: string;
};
type ChildFinance = {
  finance?: { totalBilled?: number; totalPaid?: number; balance?: number };
  studentFees?: StudentFeeAccount[];
};

const PAYMENT_CALLBACK_URL = "edutrack://payment-return";

export function ParentPaymentsScreen() {
  const { user } = useAuth();
  const [children, setChildren] = useState<Child[]>([]);
  const [studentId, setStudentId] = useState("");
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [feeAccounts, setFeeAccounts] = useState<StudentFeeAccount[]>([]);
  const [financeSummary, setFinanceSummary] = useState<ChildFinance["finance"] | null>(null);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [sharingReceipt, setSharingReceipt] = useState("");
  const [pendingReference, setPendingReference] = useState("");
  const [pendingInvoice, setPendingInvoice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [invoicesLoading, setInvoicesLoading] = useState(false);
  const invoiceRequestId = useRef(0);

  const loadChildren = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const rows = await apiRequest<Child[]>("/parent-payments/children", { token });
      setChildren(rows);
      setStudentId((current) => current || rows[0]?._id || "");
      const pending = await sessionStorage.getPendingPayment();
      if (pending) {
        setPendingReference(pending.reference);
        setPendingInvoice(pending.invoiceId);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load linked children.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  const loadInvoices = useCallback(async () => {
    const requestId = ++invoiceRequestId.current;
    if (!studentId) {
      setInvoices([]);
      setFeeAccounts([]);
      setFinanceSummary(null);
      setInvoicesLoading(false);
      return;
    }
    setInvoices([]);
    setFeeAccounts([]);
    setFinanceSummary(null);
    setInvoicesLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [rows, finance] = await Promise.all([
        apiRequest<Invoice[]>(
          `/parent-payments/children/${encodeURIComponent(studentId)}/invoices`,
          { token },
        ),
        apiRequest<ChildFinance>(
          `/parent/children/${encodeURIComponent(studentId)}/summary`,
          { token },
        ),
      ]);
      if (requestId !== invoiceRequestId.current) return;
      setInvoices(rows);
      setFeeAccounts(Array.isArray(finance.studentFees) ? finance.studentFees : []);
      setFinanceSummary(finance.finance || null);
    } catch (caught) {
      if (requestId !== invoiceRequestId.current) return;
      setError(caught instanceof Error ? caught.message : "Unable to load invoices.");
    } finally {
      if (requestId === invoiceRequestId.current) setInvoicesLoading(false);
    }
  }, [studentId]);

  const loadReceipts = useCallback(async () => {
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      setReceipts(await apiRequest<Receipt[]>("/receipts", { token }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load receipts.");
    }
  }, []);

  useEffect(() => { void loadChildren(); }, [loadChildren]);
  useEffect(() => { if (!loading) { void loadInvoices(); void loadReceipts(); } }, [loading, loadInvoices, loadReceipts]);
  useEffect(() => () => { invoiceRequestId.current += 1; }, []);

  async function startPayment(invoice: Invoice) {
    setBusyId(invoice._id);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<{ authorizationUrl: string; reference: string }>(
        "/parent-payments/initialize-payment",
        {
          method: "POST",
          token,
          body: { invoiceId: invoice._id },
        },
      );
      setPendingReference(result.reference);
      setPendingInvoice(invoice._id);
      await sessionStorage.savePendingPayment(result.reference, invoice._id);
      await Linking.openURL(result.authorizationUrl);
      setMessage("Complete payment in the secure Paystack page, then return here and verify the payment.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to initialize payment.");
    } finally {
      setBusyId("");
    }
  }

  async function verifyPayment() {
    if (!pendingReference) return;
    setBusyId(pendingInvoice);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(
        `/parent-payments/verify/${encodeURIComponent(pendingReference)}`,
        { token },
      );
      setPendingReference("");
      setPendingInvoice("");
      await sessionStorage.clearPendingPayment();
      setMessage("Payment verified successfully. Your invoice has been updated.");
      await Promise.all([loadInvoices(), loadReceipts()]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Payment is not yet verified. Try again after completing Paystack checkout.");
    } finally {
      setBusyId("");
    }
  }


  async function shareReceipt(receipt: Receipt) {
    setSharingReceipt(receipt._id);
    setError("");
    try {
      const paymentId = String(receipt.paymentId ?? "");
      if (!paymentId) throw new Error("Receipt does not include a payment reference.");

      // Validate the receipt through the JSON API first. This also runs the
      // shared access-token refresh path before requesting the HTML document.
      const tokenBeforeRefresh = await sessionStorage.getToken();
      if (!tokenBeforeRefresh) throw new Error("Please sign in again.");
      await apiRequest(`/receipts/payment/${encodeURIComponent(paymentId)}`, { token: tokenBeforeRefresh });

      // Use the same school-generated receipt HTML as the web portal so
      // mobile preserves the school's logo, theme, complete student name,
      // receipt number, payment details and official print layout.
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const response = await fetch(
        `${API_BASE_URL}/receipts/download/${encodeURIComponent(paymentId)}`,
        { headers: { Accept: "text/html", Authorization: `Bearer ${token}` } },
      );
      if (!response.ok) {
        const message = await response.text().catch(() => "");
        throw new Error(message || `Unable to load receipt (${response.status}).`);
      }
      const html = await response.text();
      if (!html.toLowerCase().includes("<html")) {
        throw new Error("The school receipt could not be prepared. Please try again.");
      }

      const file = await Print.printToFileAsync({ html });
      if (!await Sharing.isAvailableAsync()) throw new Error("Sharing is not available on this device.");
      await Sharing.shareAsync(file.uri, {
        mimeType: "application/pdf",
        dialogTitle: "Print or share school receipt",
        UTI: "com.adobe.pdf",
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to create receipt PDF.");
    } finally {
      setSharingReceipt("");
    }
  }

  const selectedChild = children.find((child) => child._id === studentId);
  const otherInvoices = invoices.filter(
    (invoice) => !invoice.studentFeeId || !feeAccounts.some((fee) => fee._id === invoice.studentFeeId),
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Invoices and payments</Text>
      <Text style={styles.subtitle}>Review your children&apos;s invoices and pay securely online.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      <Text style={styles.label}>Select child</Text>
      <View style={styles.choices}>
        {children.map((child) => (
          <Pressable key={child._id} onPress={() => {
              if (studentId !== child._id) {
                setInvoices([]);
                setFeeAccounts([]);
                setFinanceSummary(null);
              }
              setStudentId(child._id);
            }}>
            <Text style={[styles.choice, studentId === child._id && styles.choiceActive]}>
              {[child.firstName, child.middleName, child.lastName].filter(Boolean).join(" ")}
            </Text>
          </Pressable>
        ))}
      </View>
      {!!selectedChild && <Text style={styles.selected}>{selectedChild.admissionNumber}</Text>}

      {pendingReference ? (
        <View style={styles.pending}>
          <Text style={styles.pendingTitle}>Payment awaiting verification</Text>
          <Text style={styles.pendingText}>Reference: {pendingReference}</Text>
          <Text style={styles.pendingText}>After Paystack checkout, return to EduTrack and verify this transaction.</Text>
          <Pressable disabled={!!busyId} onPress={() => void verifyPayment()} style={styles.verifyButton}>
            <Text style={styles.verifyText}>{busyId ? "Verifying…" : "Verify payment"}</Text>
          </Pressable>
          <Pressable onPress={() => void Linking.openURL(PAYMENT_CALLBACK_URL)} style={styles.returnButton}>
            <Text style={styles.returnText}>Open payment return page</Text>
          </Pressable>
        </View>
      ) : null}

      <Text style={styles.sectionTitle}>Fee balance summary · all terms</Text>
      {loading || invoicesLoading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 18 }} /> : financeSummary ? (
        <View style={styles.invoice}>
          <View style={styles.row}><Text style={styles.rowLabel}>Total fees billed</Text><Text style={styles.amount}>{money(financeSummary.totalBilled)}</Text></View>
          <View style={styles.row}><Text style={styles.rowLabel}>Total paid</Text><Text style={styles.amount}>{money(financeSummary.totalPaid)}</Text></View>
          <View style={styles.row}><Text style={styles.rowLabel}>Outstanding · previous + current terms</Text><Text style={styles.balanceAmount}>{money(financeSummary.balance)}</Text></View>
        </View>
      ) : <Text style={styles.notice}>Fee balance summary is not available.</Text>}

      <Text style={styles.sectionTitle}>Fee accounts · all terms</Text>
      {loading || invoicesLoading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 25 }} /> : feeAccounts.length ? feeAccounts.map((fee) => {
        const linkedInvoice = invoices.find((invoice) => String(invoice.studentFeeId || "") === fee._id);
        const feeBalance = Number(fee.balance ?? 0);
        const feePaid = Number(fee.amountPaid ?? 0);
        const feeTotal = Number(fee.totalAmount ?? 0);
        const feeStatus = fee.status || (feeBalance <= 0 ? "paid" : feePaid > 0 ? "partial" : "unpaid");
        const linkedInvoiceStatus = linkedInvoice?.paymentStatus ?? linkedInvoice?.status ?? "unpaid";
        const canPay = feeBalance > 0 && linkedInvoice && !["paid", "cancelled"].includes(linkedInvoiceStatus);
        return (
          <View key={fee._id} style={styles.invoice}>
            <View style={styles.invoiceTop}>
              <Text style={styles.invoiceTitle}>{fee.title || "School fee"}</Text>
              <Text style={[styles.status, feeStatus === "paid" ? styles.paid : feeStatus === "cancelled" ? styles.cancelled : styles.unpaid]}>{feeStatus}</Text>
            </View>
            <Text style={styles.date}>{[fee.session, fee.term].filter(Boolean).join(" · ") || "Academic period not recorded"}</Text>
            <View style={styles.row}><Text style={styles.rowLabel}>Fee amount</Text><Text style={styles.amount}>{money(feeTotal)}</Text></View>
            <View style={styles.row}><Text style={styles.rowLabel}>Paid</Text><Text style={styles.amount}>{money(feePaid)}</Text></View>
            <View style={styles.row}><Text style={styles.rowLabel}>Outstanding</Text><Text style={styles.balanceAmount}>{money(feeBalance)}</Text></View>
            {!!fee.dueDate && <Text style={styles.date}>Due {new Date(fee.dueDate).toLocaleDateString()}</Text>}
            {canPay && linkedInvoice ? (
              <Pressable disabled={!!busyId || !!pendingReference} onPress={() => void startPayment(linkedInvoice)} style={[styles.payButton, (!!busyId || !!pendingReference) && styles.disabled]}>
                <Text style={styles.payText}>{busyId === linkedInvoice._id ? "Opening Paystack…" : "Pay this fee securely"}</Text>
              </Pressable>
            ) : feeBalance > 0 ? (
              <Text style={styles.notice}>This outstanding fee has no linked payable invoice yet. Please contact the school to issue or reconcile its payment invoice.</Text>
            ) : null}
          </View>
        );
      }) : !loading ? <View style={styles.empty}><Text style={styles.invoiceTitle}>No fee accounts found</Text><Text style={styles.subtitle}>There are no fee accounts for the selected child.</Text></View> : null}

      <Text style={styles.sectionTitle}>Other invoices</Text>
      {loading || invoicesLoading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 25 }} /> : otherInvoices.length ? otherInvoices.map((invoice) => {
        const invoiceStatus = invoice.paymentStatus ?? invoice.status ?? "unpaid";
        const paid = invoiceStatus === "paid";
        const cancelled = invoiceStatus === "cancelled";
        const invoiceTotal = invoice.totalAmount ?? invoice.amount ?? 0;
        const invoiceBalance = invoice.balanceAmount ?? invoice.balance ?? (Number(invoiceTotal) - Number(invoice.amountPaid || 0));
        return (
          <View key={invoice._id} style={styles.invoice}>
            <View style={styles.invoiceTop}>
              <Text style={styles.invoiceTitle}>{invoice.title || invoice.invoiceNumber || "School invoice"}</Text>
              <Text style={[styles.status, paid ? styles.paid : cancelled ? styles.cancelled : styles.unpaid]}>{invoiceStatus}</Text>
            </View>
            <View style={styles.row}><Text style={styles.rowLabel}>Invoice amount</Text><Text style={styles.amount}>{money(invoiceTotal)}</Text></View>
            <View style={styles.row}><Text style={styles.rowLabel}>Paid</Text><Text style={styles.amount}>{money(invoice.amountPaid)}</Text></View>
            <View style={styles.row}><Text style={styles.rowLabel}>Balance</Text><Text style={styles.amount}>{money(invoiceBalance)}</Text></View>
            {!!invoice.dueDate && <Text style={styles.date}>Due {new Date(invoice.dueDate).toLocaleDateString()}</Text>}
            {!paid && !cancelled && (
              <Pressable disabled={!!busyId || !!pendingReference} onPress={() => void startPayment(invoice)} style={[styles.payButton, (busyId === invoice._id || !!pendingReference) && styles.disabled]}>
                <Text style={styles.payText}>{busyId === invoice._id ? "Opening Paystack…" : "Pay securely"}</Text>
              </Pressable>
            )}
          </View>
        );
      }) : !loading ? <View style={styles.empty}><Text style={styles.invoiceTitle}>No invoices found</Text><Text style={styles.subtitle}>There are no invoices for the selected child.</Text></View> : null}

      <Text style={styles.sectionTitle}>Payment receipts</Text>
      {receipts.length ? receipts.map((receipt) => (
        <View key={receipt._id} style={styles.invoice}>
          <View style={styles.invoiceTop}>
            <Text style={styles.invoiceTitle}>{receipt.receiptNumber || "Payment receipt"}</Text>
            <Text style={[styles.status, styles.paid]}>Paid</Text>
          </View>
          <Text style={styles.date}>{[receipt.studentId?.firstName, receipt.studentId?.middleName, receipt.studentId?.lastName, receipt.studentId?.admissionNumber].filter(Boolean).join(" · ")}</Text>
          <View style={styles.row}><Text style={styles.rowLabel}>Amount received</Text><Text style={styles.amount}>{money(receipt.amount ?? receipt.amountPaid)}</Text></View>
          <Text style={styles.date}>{receipt.title || "School fees"} · {receipt.method || "Payment"} · {receipt.createdAt ? new Date(receipt.createdAt).toLocaleDateString() : ""}</Text>
          <Pressable disabled={Boolean(sharingReceipt)} onPress={() => void shareReceipt(receipt)} style={styles.payButton}>
            <Text style={styles.payText}>{sharingReceipt === receipt._id ? "Preparing PDF…" : "Print / share receipt"}</Text>
          </Pressable>
        </View>
      )) : <Text style={styles.notice}>No paid receipts are available yet.</Text>}
      <Text style={styles.notice}>Payments require an internet connection. EduTrack verifies the Paystack transaction before updating the invoice. Never share your card details in chat.</Text>
    </ScrollView>
  );
}

function money(value: unknown) {
  const amount = Number(value ?? 0);
  return `₦${Number.isFinite(amount) ? amount.toLocaleString("en-NG", { maximumFractionDigits: 2 }) : "0"}`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 20, marginBottom: 8 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9, fontSize: 11, fontWeight: "800" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  selected: { color: "#94A3B8", fontSize: 11, marginTop: 7 },
  sectionTitle: { color: "#142B3A", fontSize: 16, fontWeight: "900", marginTop: 24, marginBottom: 10 },
  invoice: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 15, marginBottom: 10 },
  invoiceTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  invoiceTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900", flex: 1 },
  status: { textTransform: "capitalize", paddingHorizontal: 8, paddingVertical: 6, borderRadius: 8, overflow: "hidden", fontSize: 9, fontWeight: "900", marginLeft: 8 },
  paid: { color: "#166534", backgroundColor: "#DCFCE7" },
  unpaid: { color: "#92400E", backgroundColor: "#FEF3C7" },
  cancelled: { color: "#991B1B", backgroundColor: "#FEE2E2" },
  row: { flexDirection: "row", justifyContent: "space-between", marginTop: 10 },
  rowLabel: { color: "#64748B", fontSize: 11 },
  amount: { color: "#1E293B", fontSize: 11, fontWeight: "900" },
  balanceAmount: { color: "#B45309", fontSize: 11, fontWeight: "900" },
  date: { color: "#94A3B8", fontSize: 10, marginTop: 9 },
  payButton: { backgroundColor: "#0B6E99", borderRadius: 9, padding: 13, alignItems: "center", marginTop: 13 },
  payText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  pending: { backgroundColor: "#FFF2D8", borderRadius: 13, padding: 14, marginTop: 18 },
  pendingTitle: { color: "#92400E", fontSize: 13, fontWeight: "900" },
  pendingText: { color: "#92400E", fontSize: 11, lineHeight: 17, marginTop: 6 },
  verifyButton: { backgroundColor: "#0B6E99", borderRadius: 9, padding: 12, alignItems: "center", marginTop: 12 },
  verifyText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  returnButton: { alignSelf: "flex-start", paddingVertical: 10 },
  returnText: { color: "#92400E", fontSize: 11, fontWeight: "800" },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 18, marginTop: 8 },
  notice: { color: "#8A4B08", backgroundColor: "#FFF2D8", borderRadius: 10, padding: 12, marginTop: 18, fontSize: 11, lineHeight: 17 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
