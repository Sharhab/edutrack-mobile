import { useCallback, useEffect, useState } from "react";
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
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type Child = { _id: string; firstName?: string; lastName?: string; admissionNumber?: string };
type Invoice = {
  _id: string;
  invoiceNumber?: string;
  title?: string;
  amount?: number;
  amountPaid?: number;
  balance?: number;
  status?: string;
  dueDate?: string;
  createdAt?: string;
};

const PAYMENT_CALLBACK_URL = process.env.EXPO_PUBLIC_PAYSTACK_CALLBACK_URL || "edutrack://payment-return";

export function ParentPaymentsScreen() {
  const { user } = useAuth();
  const [children, setChildren] = useState<Child[]>([]);
  const [studentId, setStudentId] = useState("");
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [pendingReference, setPendingReference] = useState("");
  const [pendingInvoice, setPendingInvoice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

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
    if (!studentId) {
      setInvoices([]);
      return;
    }
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const rows = await apiRequest<Invoice[]>(
        `/parent-payments/children/${encodeURIComponent(studentId)}/invoices`,
        { token },
      );
      setInvoices(rows);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load invoices.");
    }
  }, [studentId]);

  useEffect(() => { void loadChildren(); }, [loadChildren]);
  useEffect(() => { if (!loading) void loadInvoices(); }, [loading, loadInvoices]);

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
          body: { invoiceId: invoice._id, callbackUrl: PAYMENT_CALLBACK_URL },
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
      await loadInvoices();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Payment is not yet verified. Try again after completing Paystack checkout.");
    } finally {
      setBusyId("");
    }
  }

  const selectedChild = children.find((child) => child._id === studentId);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Invoices and payments</Text>
      <Text style={styles.subtitle}>Review your children's invoices and pay securely online.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      <Text style={styles.label}>Select child</Text>
      <View style={styles.choices}>
        {children.map((child) => (
          <Pressable key={child._id} onPress={() => setStudentId(child._id)}>
            <Text style={[styles.choice, studentId === child._id && styles.choiceActive]}>
              {child.firstName} {child.lastName}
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

      <Text style={styles.sectionTitle}>Invoices</Text>
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 25 }} /> : invoices.length ? invoices.map((invoice) => {
        const paid = invoice.status === "paid";
        return (
          <View key={invoice._id} style={styles.invoice}>
            <View style={styles.invoiceTop}>
              <Text style={styles.invoiceTitle}>{invoice.title || invoice.invoiceNumber || "School invoice"}</Text>
              <Text style={[styles.status, paid ? styles.paid : styles.unpaid]}>{invoice.status || "pending"}</Text>
            </View>
            <View style={styles.row}><Text style={styles.rowLabel}>Invoice amount</Text><Text style={styles.amount}>{money(invoice.amount)}</Text></View>
            <View style={styles.row}><Text style={styles.rowLabel}>Paid</Text><Text style={styles.amount}>{money(invoice.amountPaid)}</Text></View>
            <View style={styles.row}><Text style={styles.rowLabel}>Balance</Text><Text style={styles.amount}>{money(invoice.balance ?? (Number(invoice.amount || 0) - Number(invoice.amountPaid || 0)))}</Text></View>
            {!!invoice.dueDate && <Text style={styles.date}>Due {new Date(invoice.dueDate).toLocaleDateString()}</Text>}
            {!paid && (
              <Pressable disabled={!!busyId || !!pendingReference} onPress={() => void startPayment(invoice)} style={[styles.payButton, (busyId === invoice._id || !!pendingReference) && styles.disabled]}>
                <Text style={styles.payText}>{busyId === invoice._id ? "Opening Paystack…" : "Pay securely"}</Text>
              </Pressable>
            )}
          </View>
        );
      }) : !loading ? <View style={styles.empty}><Text style={styles.invoiceTitle}>No invoices found</Text><Text style={styles.subtitle}>There are no invoices for the selected child.</Text></View> : null}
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
  row: { flexDirection: "row", justifyContent: "space-between", marginTop: 10 },
  rowLabel: { color: "#64748B", fontSize: 11 },
  amount: { color: "#1E293B", fontSize: 11, fontWeight: "900" },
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
