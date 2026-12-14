import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { apiRequest } from "@/api/client";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type Item = { _id: string; name: string; isCurrent?: boolean; sessionId?: string | { _id?: string }; level?: string | { name?: string } };

function referenceId(value: string | { _id?: string } | null | undefined) {
  return typeof value === "string" ? value : value?._id ?? "";
}
type FeePlan = {
  _id: string;
  title: string;
  amount?: number;
  totalAmount?: number;
  classId?: string | { _id: string; name?: string };
  description?: string;
  paymentPolicy?: { mode?: string; minimumPaymentAmount?: number; installmentAmount?: number };
};
type AssignableStudent = { _id: string; firstName: string; middleName?: string; lastName: string; admissionNumber?: string; classId?: string | { _id: string; name?: string } };
type StudentFee = {
  _id: string;
  studentId: { _id: string; firstName: string; middleName?: string; lastName: string; admissionNumber?: string } | string;
  title?: string;
  totalAmount?: number;
  amountExpected?: number;
  amountPaid?: number;
  balance?: number;
  status?: string;
  sessionId?: string | { _id?: string; name?: string };
  termId?: string | { _id?: string; name?: string };
};
type Invoice = {
  _id: string;
  invoiceNumber?: string;
  title?: string;
  studentId: { firstName?: string; middleName?: string; lastName?: string; admissionNumber?: string } | string;
  amount?: number;
  totalAmount?: number;
  amountPaid?: number;
  balance?: number;
  status?: string;
  dueDate?: string;
};
type Payment = {
  _id: string;
  studentId?: { firstName?: string; middleName?: string; lastName?: string; admissionNumber?: string; classId?: { name?: string; level?: string } | string } | string;
  studentName?: string;
  studentFeeId?: { title?: string; totalAmount?: number; amountPaid?: number; balance?: number; status?: string; session?: string; term?: string } | string;
  amount: number;
  method?: string;
  status?: string;
  reference?: string;
  paidAt?: string;
  createdAt?: string;
};

type Receipt = { _id: string; paymentId?: string; receiptNumber?: string; amount?: number; amountPaid?: number; method?: string; status?: string; reference?: string; title?: string; session?: string; term?: string; createdAt?: string; studentId?: { firstName?: string; middleName?: string; lastName?: string; admissionNumber?: string } };
type Tab = "plans" | "invoices" | "payments" | "receipts";

function studentName(student: StudentFee["studentId"]) {
  if (typeof student === "string") return "Student";
  return [student.firstName, student.middleName, student.lastName].filter(Boolean).join(" ") || "Student";
}

export function SchoolFinanceManagementScreen() {
  const { user } = useAuth();
  const [classes, setClasses] = useState<Item[]>([]);
  const [sessions, setSessions] = useState<Item[]>([]);
  const [terms, setTerms] = useState<Item[]>([]);
  const [plans, setPlans] = useState<FeePlan[]>([]);
  const [studentFees, setStudentFees] = useState<StudentFee[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [sharingReceipt, setSharingReceipt] = useState("");
  const [tab, setTab] = useState<Tab>("plans");
  const [invoiceFilter, setInvoiceFilter] = useState<"all" | "paid" | "partial" | "unpaid">("all");
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [paymentSearch, setPaymentSearch] = useState("");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("all");
  const [classId, setClassId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [termId, setTermId] = useState("");
  const [title, setTitle] = useState("");
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [policy, setPolicy] = useState<"full_only" | "flexible_partial" | "fixed_installment">("full_only");
  const [minimumPayment, setMinimumPayment] = useState("");
  const [installmentAmount, setInstallmentAmount] = useState("");
  const [selectedPlan, setSelectedPlan] = useState("");
  const [assignableStudents, setAssignableStudents] = useState<AssignableStudent[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [selectedFee, setSelectedFee] = useState<StudentFee | null>(null);
  const [paymentClassId, setPaymentClassId] = useState("");
  const [paymentClassSearch, setPaymentClassSearch] = useState("");
  const [paymentStudentSearch, setPaymentStudentSearch] = useState("");
  const [paymentStudentId, setPaymentStudentId] = useState("");
  const [paymentStudents, setPaymentStudents] = useState<AssignableStudent[]>([]);
  const [paymentStudentFees, setPaymentStudentFees] = useState<StudentFee[]>([]);
  const [loadingPaymentStudents, setLoadingPaymentStudents] = useState(false);
  const [loadingPaymentFees, setLoadingPaymentFees] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "bank_transfer" | "pos">("cash");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [bulkTitle, setBulkTitle] = useState("");
  const [bulkDescription, setBulkDescription] = useState("");
  const [bulkSessionId, setBulkSessionId] = useState("");
  const [bulkTermId, setBulkTermId] = useState("");
  const [bulkSelectedClasses, setBulkSelectedClasses] = useState<string[]>([]);
  const [bulkAmounts, setBulkAmounts] = useState<Record<string, string>>({});
  const [bulkPolicy, setBulkPolicy] = useState<"full_only" | "flexible_partial" | "fixed_installment">("full_only");
  const [bulkMinimum, setBulkMinimum] = useState("");
  const [bulkInstallment, setBulkInstallment] = useState("");
  const [invoiceDetail, setInvoiceDetail] = useState<Record<string, unknown> | null>(null);
  const [loadingInvoiceId, setLoadingInvoiceId] = useState("");
  const [expandedPaymentId, setExpandedPaymentId] = useState("");
  const [receiptDetail, setReceiptDetail] = useState<Record<string, unknown> | null>(null);
  const [loadingReceiptId, setLoadingReceiptId] = useState("");

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [classRows, sessionRows, termRows, planRows, feeRows, invoiceRows, paymentRows, receiptRows] = await Promise.all([
        apiRequest<Item[]>("/classes", { token }),
        apiRequest<Item[]>("/sessions", { token }),
        apiRequest<Item[]>("/terms", { token }),
        apiRequest<FeePlan[]>("/finance/fees/plans", { token }),
        apiRequest<StudentFee[]>("/finance/fees/student-fees", { token }),
        apiRequest<Invoice[]>("/finance/fees/invoices", { token }),
        apiRequest<Payment[]>("/finance/fees/payments", { token }),
        apiRequest<Receipt[]>("/receipts", { token }),
      ]);
      setClasses(classRows);
      setSessions(sessionRows);
      setTerms(termRows);
      setPlans(planRows);
      setStudentFees(feeRows);
      setInvoices(invoiceRows);
      setPayments(paymentRows);
      setReceipts(receiptRows);
      const currentSession = sessionRows.find((item) => item.isCurrent) ?? sessionRows[0];
      const currentSessionTerms = termRows.filter((item) => !referenceId(item.sessionId) || referenceId(item.sessionId) === currentSession?._id);
      const currentTerm = currentSessionTerms.find((item) => item.isCurrent) ?? currentSessionTerms[0];
      setClassId((current) => current || classRows[0]?._id || "");
      setSessionId((current) => current || currentSession?._id || "");
      setTermId((current) => current || currentTerm?._id || "");
      setSelectedPlan((current) => current || planRows[0]?._id || "");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load school finance data.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  async function createFeePlan() {
    setError("");
    setMessage("");
    const numericAmount = Number(amount);
    if (!title.trim() || (!editingPlanId && (!classId || !sessionId || !termId)) || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError(editingPlanId ? "Enter a fee title and valid amount." : "Enter a fee title, amount, class, session and term.");
      return;
    }
    if (policy === "flexible_partial" && minimumPayment && (Number(minimumPayment) <= 0 || Number(minimumPayment) > numericAmount)) {
      setError("Minimum payment must be greater than zero and cannot exceed the fee amount.");
      return;
    }
    if (policy === "fixed_installment" && (Number(installmentAmount) <= 0 || Number(installmentAmount) > numericAmount)) {
      setError("Enter a valid installment amount that does not exceed the fee.");
      return;
    }

    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const payload = {
        title: title.trim(),
        amount: numericAmount,
        description: description.trim(),
        paymentPolicy: {
          mode: policy,
          minimumPaymentAmount: policy === "flexible_partial" && minimumPayment ? Number(minimumPayment) : null,
          installmentAmount: policy === "fixed_installment" ? Number(installmentAmount) : null,
        },
      };
      if (editingPlanId) {
        await apiRequest(`/finance/fees/plans/${encodeURIComponent(editingPlanId)}`, {
          method: "PATCH", token, body: payload,
        });
        setMessage("Fee plan updated. Existing student balances and recorded payments were preserved.");
      } else {
        await apiRequest("/finance/fees/plans", {
          method: "POST", token, body: { ...payload, classId, sessionId, termId },
        });
        setMessage("Fee plan created.");
      }
      setEditingPlanId(null);
      setTitle("");
      setAmount("");
      setDescription("");
      setMinimumPayment("");
      setInstallmentAmount("");
      setPolicy("full_only");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to create fee plan.");
    } finally {
      setSaving(false);
    }
  }

  async function assignPlan() {
    if (!selectedPlan || !classId) {
      setError("Select a fee plan and class.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const plan = plans.find((item) => item._id === selectedPlan);
      const planClassId = typeof plan?.classId === "string" ? plan.classId : plan?.classId?._id;
      if (!planClassId) throw new Error("This fee plan has no linked class. Refresh fee plans and try again.");
      const result = await apiRequest<{
        success: boolean;
        message?: string;
        summary?: { totalStudents: number; assigned: number; alreadyAssigned: number; failed: number };
      }>("/finance/fees/assign-class", {
        method: "POST",
        token,
        body: { feePlanId: selectedPlan, classId: planClassId },
      });
      const summary = result.summary;
      if (summary) {
        const summaryText = `Students: ${summary.totalStudents} · assigned: ${summary.assigned} · already assigned: ${summary.alreadyAssigned} · failed: ${summary.failed}`;
        if (!result.success || summary.failed > 0) setError(`Fee assignment completed with some failures. ${summaryText}`);
        else setMessage(`Fee plan assigned successfully. ${summaryText}`);
      } else {
        setMessage(result.message || "Fee plan assignment completed.");
      }
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to assign fee plan.");
    } finally {
      setSaving(false);
    }
  }


  async function createAndAssignBulkFees() {
    setError("");
    setMessage("");
    if (!bulkTitle.trim() || !bulkSessionId || !bulkTermId || bulkSelectedClasses.length === 0) {
      setError("Enter a fee title, select a session and term, and choose at least one class.");
      return;
    }
    const amounts = bulkSelectedClasses.map((id) => Number(bulkAmounts[id]));
    if (amounts.some((value) => !Number.isFinite(value) || value <= 0)) {
      setError("Enter a valid fee amount greater than zero for every selected class.");
      return;
    }
    const minimumClassAmount = Math.min(...amounts);
    const minimum = bulkMinimum.trim() ? Number(bulkMinimum) : null;
    const installment = bulkInstallment.trim() ? Number(bulkInstallment) : null;
    if (bulkPolicy === "flexible_partial" && minimum !== null && (!Number.isFinite(minimum) || minimum <= 0 || minimum > minimumClassAmount)) {
      setError("The minimum payment cannot exceed any selected class fee."); return;
    }
    if (bulkPolicy === "fixed_installment" && (installment === null || !Number.isFinite(installment) || installment <= 0 || installment > minimumClassAmount)) {
      setError("The installment cannot exceed any selected class fee."); return;
    }
    setSaving(true);
    const failures: string[] = [];
    let created = 0, updated = 0, assigned = 0;
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const paymentPolicy = {
        mode: bulkPolicy,
        minimumPaymentAmount: bulkPolicy === "flexible_partial" ? minimum : null,
        installmentAmount: bulkPolicy === "fixed_installment" ? installment : null,
      };
      for (const selectedClassId of bulkSelectedClasses) {
        const className = classes.find((item) => item._id === selectedClassId)?.name || selectedClassId;
        try {
          const existing = plans.find((plan) => {
            const planClass = typeof plan.classId === "string" ? plan.classId : plan.classId?._id;
            const sessionRef = (plan as FeePlan & { sessionId?: string | { _id?: string } }).sessionId;
            const termRef = (plan as FeePlan & { termId?: string | { _id?: string } }).termId;
            const session = typeof sessionRef === "string" ? sessionRef : sessionRef?._id;
            const term = typeof termRef === "string" ? termRef : termRef?._id;
            return planClass === selectedClassId && session === bulkSessionId && term === bulkTermId;
          });
          const payload = { title: bulkTitle.trim(), amount: Number(bulkAmounts[selectedClassId]), description: bulkDescription.trim(), paymentPolicy };
          let feePlanId: string;
          if (existing) {
            await apiRequest(`/finance/fees/plans/${encodeURIComponent(existing._id)}`, { method: "PATCH", token, body: payload });
            feePlanId = existing._id; updated++;
          } else {
            const result = await apiRequest<{ _id?: string; data?: { _id?: string } }>("/finance/fees/plans", {
              method: "POST", token, body: { ...payload, classId: selectedClassId, sessionId: bulkSessionId, termId: bulkTermId },
            });
            feePlanId = String(result?._id ?? result?.data?._id ?? "");
            if (!feePlanId) throw new Error("The server did not return the created fee-plan ID.");
            created++;
          }
          const assignment = await apiRequest<{ success?: boolean; summary?: { failed?: number } }>("/finance/fees/assign-class", {
            method: "POST", token, body: { classId: selectedClassId, feePlanId },
          });
          if (Number(assignment.summary?.failed ?? 0) > 0 || assignment.success === false) failures.push(`${className}: some student assignments failed.`);
          else assigned++;
        } catch (caught) {
          failures.push(`${className}: ${caught instanceof Error ? caught.message : "Fee creation or assignment failed."}`);
        }
      }
      await load();
      const summary = `Created ${created} plan(s), updated ${updated} existing plan(s), assigned ${assigned} class(es).`;
      if (failures.length) setError(`${summary} Attention required: ${failures.join("; ")}`);
      else {
        setMessage(`${summary} Existing student balances and payment history were preserved.`);
        setBulkSelectedClasses([]); setBulkAmounts({});
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Bulk fee assignment failed.");
    } finally { setSaving(false); }
  }

  async function viewInvoiceDetails(invoice: Invoice) {
    setLoadingInvoiceId(invoice._id); setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const detail = await apiRequest<Record<string, unknown>>(`/finance/fees/invoices/${encodeURIComponent(invoice._id)}`, { token });
      setInvoiceDetail(detail);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load invoice details.");
    } finally { setLoadingInvoiceId(""); }
  }

  async function loadAssignableStudents() {
    const plan = plans.find((item) => item._id === selectedPlan);
    const planClassId = typeof plan?.classId === "string" ? plan.classId : plan?.classId?._id;
    if (!plan || !planClassId) {
      setError("Select a valid fee plan first.");
      return;
    }
    setLoadingStudents(true);
    setError("");
    setMessage("");
    setSelectedStudentId("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const rows = await apiRequest<AssignableStudent[]>(
        `/students?classId=${encodeURIComponent(planClassId)}&status=active`,
        { token },
      );
      setAssignableStudents(rows);
      if (!rows.length) setMessage("No active students are currently enrolled in this fee plan's class.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load students for this fee plan.");
    } finally {
      setLoadingStudents(false);
    }
  }

  async function assignPlanToStudent() {
    if (!selectedPlan || !selectedStudentId) {
      setError("Select a fee plan and a student.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<{ message?: string }>(
        "/finance/fees/assign-student",
        {
          method: "POST",
          token,
          body: { feePlanId: selectedPlan, studentId: selectedStudentId },
        },
      );
      setMessage(result.message || "Fee assigned to student and invoice created.");
      setSelectedStudentId("");
      await load();
      await loadAssignableStudents();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to assign fee to student.");
    } finally {
      setSaving(false);
    }
  }

  async function loadPaymentStudents(nextClassId: string) {
    setPaymentClassId(nextClassId);
    setPaymentStudentId("");
    setPaymentStudentSearch("");
    setPaymentStudents([]);
    setPaymentStudentFees([]);
    setSelectedFee(null);
    setPaymentAmount("");
    if (!nextClassId) return;
    setLoadingPaymentStudents(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const rows = await apiRequest<AssignableStudent[]>(
        `/students?classIds=${encodeURIComponent(nextClassId)}`, { token },
      );
      setPaymentStudents(rows);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load students for this class.");
    } finally {
      setLoadingPaymentStudents(false);
    }
  }

  async function loadPaymentStudentFees(nextStudentId: string) {
    setPaymentStudentId(nextStudentId);
    setPaymentStudentFees([]);
    setSelectedFee(null);
    setPaymentAmount("");
    if (!nextStudentId) return;
    setLoadingPaymentFees(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const rows = await apiRequest<StudentFee[]>(
        `/finance/fees/student-fees?studentId=${encodeURIComponent(nextStudentId)}`, { token },
      );
      setPaymentStudentFees(rows.filter((fee) =>
        String(fee.status || "").toLowerCase() !== "paid" &&
        Number(fee.balance ?? fee.amountExpected ?? 0) > 0 &&
        referenceId(fee.sessionId) === sessionId &&
        referenceId(fee.termId) === termId
      ));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load outstanding student fees.");
    } finally {
      setLoadingPaymentFees(false);
    }
  }

  async function recordPayment() {
    if (!selectedFee) return;
    const numericAmount = Number(paymentAmount);
    const studentId = typeof selectedFee.studentId === "string" ? selectedFee.studentId : selectedFee.studentId._id;
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > Number(selectedFee.balance ?? selectedFee.amountExpected ?? 0)) {
      setError("Enter a valid payment amount not greater than the outstanding balance.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest("/finance/fees/payments/manual", {
        method: "POST",
        token,
        body: { studentId, studentFeeId: selectedFee._id, amount: numericAmount, method: paymentMethod },
      });
      setSelectedFee(null);
      setPaymentAmount("");
      setMessage("Manual payment recorded.");
      if (paymentStudentId) await loadPaymentStudentFees(paymentStudentId);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to record payment.");
    } finally {
      setSaving(false);
    }
  }


  async function cancelPayment(payment: Payment) {
    Alert.alert(
      "Cancel recorded payment?",
      "This reverses the payment from the student's fee balance, updates the invoice and marks its receipt as cancelled. Continue only if this payment was recorded incorrectly.",
      [
        { text: "Keep payment", style: "cancel" },
        {
          text: "Cancel payment",
          style: "destructive",
          onPress: () => {
            void (async () => {
              setSaving(true);
              setError("");
              setMessage("");
              try {
                const token = await sessionStorage.getToken();
                if (!token) throw new Error("Please sign in again.");
                await apiRequest(`/finance/fees/payments/${encodeURIComponent(payment._id)}/cancel`, {
                  method: "PATCH",
                  token,
                });
                setMessage("Payment cancelled. Student balance, invoice and receipt status have been updated.");
                await load();
              } catch (caught) {
                setError(caught instanceof Error ? caught.message : "Unable to cancel payment.");
              } finally {
                setSaving(false);
              }
            })();
          },
        },
      ],
    );
  }

  async function viewReceiptDetails(receipt: Receipt) {
    setLoadingReceiptId(receipt._id);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const paymentId = String(receipt.paymentId ?? "");
      if (!paymentId) throw new Error("Receipt does not include a payment reference.");
      const detail = await apiRequest<Record<string, unknown>>(`/receipts/payment/${encodeURIComponent(paymentId)}`, { token });
      setReceiptDetail(detail);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load receipt details.");
    } finally { setLoadingReceiptId(""); }
  }

  async function shareReceipt(receipt: Receipt) {
    setSharingReceipt(receipt._id);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const paymentId = String(receipt.paymentId ?? "");
      if (!paymentId) throw new Error("Receipt does not include a payment reference.");
      const detail = await apiRequest<Record<string, unknown>>(`/receipts/payment/${encodeURIComponent(paymentId)}`, { token });
      const student = detail.student && typeof detail.student === "object" ? detail.student as Record<string, unknown> : receipt.studentId;
      const school = detail.school && typeof detail.school === "object" ? detail.school as Record<string, unknown> : {};
      const amount = Number(detail.amount ?? receipt.amount ?? detail.amountPaid ?? receipt.amountPaid ?? 0);
      const safe = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>
        body{font-family:Arial,sans-serif;padding:28px;color:#172b3a}.receipt{border:2px solid #0b6e99;border-radius:10px;padding:25px;max-width:700px;margin:auto}
        h1{color:#0b6e99;font-size:23px;margin:0 0 5px}.muted{color:#64748b;font-size:12px}h2{margin-top:28px;font-size:17px}
        .row{display:flex;justify-content:space-between;border-bottom:1px solid #e2e8f0;padding:12px 0;gap:15px}
        .amount{font-size:24px;font-weight:bold;color:#0b6e99;margin:22px 0}.footer{margin-top:30px;color:#64748b;font-size:11px}
      </style></head><body><main class="receipt">
        <h1>${safe(school.name || "EduTrack School")}</h1><div class="muted">${safe(school.address)} · ${safe(school.phone)}</div>
        <h2>Payment receipt</h2><div class="row"><span>Receipt number</span><strong>${safe(detail.receiptNumber ?? detail.receiptId ?? receipt.receiptNumber)}</strong></div>
        <div class="row"><span>Student</span><strong>${safe([student?.firstName, student?.middleName, student?.lastName].filter(Boolean).join(" "))}</strong></div>
        <div class="row"><span>Admission number</span><strong>${safe(student?.admissionNumber)}</strong></div>
        <div class="row"><span>Purpose</span><strong>${safe(detail.title ?? receipt.title ?? "School fees")}</strong></div>
        <div class="row"><span>Session / Term</span><strong>${safe(detail.session ?? receipt.session)} / ${safe(detail.term ?? receipt.term)}</strong></div>
        <div class="row"><span>Payment method</span><strong>${safe(detail.method ?? receipt.method)}</strong></div>
        <div class="row"><span>Reference</span><strong>${safe(detail.reference ?? receipt.reference)}</strong></div>
        <div class="amount">Amount received: ₦${amount.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
        <div class="footer">Payment confirmed by EduTrack. Keep this receipt for your records.</div>
      </main></body></html>`;
      const file = await Print.printToFileAsync({ html });
      if (!await Sharing.isAvailableAsync()) throw new Error("Sharing is not available on this device.");
      await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: "Print or share payment receipt", UTI: "com.adobe.pdf" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to create receipt PDF.");
    } finally {
      setSharingReceipt("");
    }
  }

  const filteredInvoices = invoices.filter((invoice) => {
    const status = String(invoice.status || "unpaid").toLowerCase();
    const matchesStatus = invoiceFilter === "all" || status === invoiceFilter;
    const student = typeof invoice.studentId === "object"
      ? [invoice.studentId.firstName, invoice.studentId.middleName, invoice.studentId.lastName, invoice.studentId.admissionNumber].filter(Boolean).join(" ")
      : String(invoice.studentId || "");
    const query = invoiceSearch.trim().toLowerCase();
    const matchesSearch = !query || [invoice.invoiceNumber, invoice.title, student].filter(Boolean).join(" ").toLowerCase().includes(query);
    return matchesStatus && matchesSearch;
  });
  const filteredPayments = payments.filter((payment) => {
    const status = String(payment.status || "unknown").toLowerCase();
    const matchesStatus = paymentStatusFilter === "all" || status === paymentStatusFilter;
    const student = typeof payment.studentId === "object"
      ? [payment.studentId.firstName, payment.studentId.middleName, payment.studentId.lastName].filter(Boolean).join(" ")
      : String(payment.studentId || "");
    const query = paymentSearch.trim().toLowerCase();
    return matchesStatus && (!query || [student, payment.method, payment.status].filter(Boolean).join(" ").toLowerCase().includes(query));
  });
  const invoiceTotals = invoices.reduce((totals, invoice) => ({
    billed: totals.billed + Number(invoice.totalAmount ?? invoice.amount ?? 0),
    paid: totals.paid + Number(invoice.amountPaid ?? 0),
    outstanding: totals.outstanding + Number(invoice.balance ?? (Number(invoice.totalAmount ?? invoice.amount ?? 0) - Number(invoice.amountPaid ?? 0))),
  }), { billed: 0, paid: 0, outstanding: 0 });
  const invoiceCounts = {
    all: invoices.length,
    paid: invoices.filter((item) => item.status === "paid").length,
    partial: invoices.filter((item) => item.status === "partial").length,
    unpaid: invoices.filter((item) => item.status === "unpaid").length,
  };
  const paymentTotals = {
    successful: payments.filter((item) => ["paid", "success", "successful"].includes(String(item.status || "").toLowerCase()))
      .reduce((sum, item) => sum + Number(item.amount || 0), 0),
    pending: payments.filter((item) => ["pending", "processing"].includes(String(item.status || "").toLowerCase())).length,
    records: payments.length,
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>School fee management</Text>
      <Text style={styles.subtitle}>Create fee plans, assign them to classes, generate invoices and record payments.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      <View style={styles.tabs}>
        {(["plans", "invoices", "payments", "receipts"] as Tab[]).map((item) => (
          <Pressable key={item} onPress={() => setTab(item)}>
            <Text style={[styles.tab, tab === item && styles.tabActive]}>{item}</Text>
          </Pressable>
        ))}
      </View>

      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : null}

      {tab === "plans" && (
        <>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{editingPlanId ? "Edit fee plan" : "Create fee plan"}</Text>
            <Text style={styles.label}>Title</Text>
            <TextInput value={title} onChangeText={setTitle} style={styles.input} placeholder="e.g. First Term Tuition" />
            <Text style={styles.label}>Amount (NGN)</Text>
            <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" style={styles.input} placeholder="Amount" />
            <Text style={styles.label}>Class</Text>
            <View style={styles.choices}>{classes.map((item) => <Pressable key={item._id} onPress={() => setClassId(item._id)}><Text style={[styles.choice, classId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>)}</View>
            <Text style={styles.label}>Session</Text>
            <View style={styles.choices}>{sessions.map((item) => <Pressable key={item._id} onPress={() => { setSessionId(item._id); setTermId(""); }}><Text style={[styles.choice, sessionId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>)}</View>
            <Text style={styles.label}>Term</Text>
            <View style={styles.choices}>{terms.filter((item) => !referenceId(item.sessionId) || referenceId(item.sessionId) === sessionId).map((item) => <Pressable key={item._id} onPress={() => setTermId(item._id)}><Text style={[styles.choice, termId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>)}</View>
            <Text style={styles.label}>Payment policy</Text>
            <View style={styles.choices}>
              {(["full_only", "flexible_partial", "fixed_installment"] as const).map((item) => <Pressable key={item} onPress={() => setPolicy(item)}><Text style={[styles.choice, policy === item && styles.choiceActive]}>{item.replace("_", " ")}</Text></Pressable>)}
            </View>
            {policy === "flexible_partial" && <><Text style={styles.label}>Minimum payment (optional)</Text><TextInput value={minimumPayment} onChangeText={setMinimumPayment} keyboardType="decimal-pad" style={styles.input} placeholder="Minimum payment" /></>}
            {policy === "fixed_installment" && <><Text style={styles.label}>Installment amount</Text><TextInput value={installmentAmount} onChangeText={setInstallmentAmount} keyboardType="decimal-pad" style={styles.input} placeholder="Installment amount" /></>}
            <Text style={styles.label}>Description</Text>
            <TextInput value={description} onChangeText={setDescription} style={styles.input} placeholder="Optional description" />
            <Pressable disabled={saving} onPress={() => void createFeePlan()} style={[styles.primaryButton, saving && styles.disabled]}><Text style={styles.primaryText}>{saving ? "Saving…" : editingPlanId ? "Save fee plan changes" : "Create fee plan"}</Text></Pressable>
            {editingPlanId && <Pressable onPress={() => { setEditingPlanId(null); setTitle(""); setAmount(""); setDescription(""); setMinimumPayment(""); setInstallmentAmount(""); setPolicy("full_only"); }} style={styles.cancel}><Text style={styles.cancelText}>Cancel editing</Text></Pressable>}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Create and assign fees to multiple classes</Text>
            <Text style={styles.meta}>Set a separate amount for each class. Existing plans for the same class and academic period are updated without resetting student balances or payment history.</Text>
            <Text style={styles.label}>Fee-plan title</Text>
            <TextInput value={bulkTitle} onChangeText={setBulkTitle} style={styles.input} placeholder="e.g. First Term Tuition" />
            <Text style={styles.label}>Academic session</Text>
            <View style={styles.choices}>{sessions.map((item) => <Pressable key={item._id} onPress={() => { setBulkSessionId(item._id); setBulkTermId(""); }}><Text style={[styles.choice, bulkSessionId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>)}</View>
            <Text style={styles.label}>Term</Text>
            <View style={styles.choices}>{terms.filter((item) => !referenceId(item.sessionId) || referenceId(item.sessionId) === bulkSessionId).map((item) => <Pressable key={item._id} onPress={() => setBulkTermId(item._id)}><Text style={[styles.choice, bulkTermId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>)}</View>
            <Text style={styles.label}>Description (optional)</Text>
            <TextInput value={bulkDescription} onChangeText={setBulkDescription} style={styles.input} placeholder="What does this fee cover?" />
            <Text style={styles.label}>Select classes and set amounts ({bulkSelectedClasses.length} selected)</Text>
            <View style={styles.choices}>{classes.map((item) => {
              const selected = bulkSelectedClasses.includes(item._id);
              return <Pressable key={item._id} onPress={() => setBulkSelectedClasses((current) => selected ? current.filter((id) => id !== item._id) : [...current, item._id])}>
                <Text style={[styles.choice, selected && styles.choiceActive]}>{selected ? "✓ " : ""}{item.name}</Text>
              </Pressable>;
            })}</View>
            {bulkSelectedClasses.map((id) => <View key={id}>
              <Text style={styles.label}>{classes.find((item) => item._id === id)?.name || "Class"} amount (₦)</Text>
              <TextInput value={bulkAmounts[id] || ""} onChangeText={(value) => setBulkAmounts((current) => ({ ...current, [id]: value }))} keyboardType="decimal-pad" style={styles.input} placeholder="Enter amount" />
            </View>)}
            <Text style={styles.label}>Parent payment policy</Text>
            <View style={styles.choices}>{(["full_only", "flexible_partial", "fixed_installment"] as const).map((item) => <Pressable key={item} onPress={() => setBulkPolicy(item)}><Text style={[styles.choice, bulkPolicy === item && styles.choiceActive]}>{item.replace(/_/g, " ")}</Text></Pressable>)}</View>
            {bulkPolicy === "flexible_partial" && <><Text style={styles.label}>Minimum payment (optional)</Text><TextInput value={bulkMinimum} onChangeText={setBulkMinimum} keyboardType="decimal-pad" style={styles.input} placeholder="Minimum amount" /></>}
            {bulkPolicy === "fixed_installment" && <><Text style={styles.label}>Installment amount</Text><TextInput value={bulkInstallment} onChangeText={setBulkInstallment} keyboardType="decimal-pad" style={styles.input} placeholder="Installment amount" /></>}
            <Pressable disabled={saving || !bulkSelectedClasses.length} onPress={() => void createAndAssignBulkFees()} style={[styles.primaryButton, (saving || !bulkSelectedClasses.length) && styles.disabled]}><Text style={styles.primaryText}>{saving ? "Processing classes…" : "Create plans and assign fees"}</Text></Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Existing fee plans ({plans.length})</Text>
            {plans.map((plan) => (
              <View key={plan._id} style={styles.planRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{plan.title}</Text>
                  <Text style={styles.meta}>{money(plan.totalAmount ?? plan.amount)} · {String(plan.paymentPolicy?.mode || "full only").replace(/_/g, " ")}</Text>
                </View>
                <Pressable onPress={() => {
                  setEditingPlanId(plan._id);
                  setTitle(plan.title);
                  setAmount(String(plan.totalAmount ?? plan.amount ?? ""));
                  setDescription(plan.description || "");
                  setPolicy((plan.paymentPolicy?.mode as "full_only" | "flexible_partial" | "fixed_installment") || "full_only");
                  setMinimumPayment(String(plan.paymentPolicy?.minimumPaymentAmount ?? ""));
                  setInstallmentAmount(String(plan.paymentPolicy?.installmentAmount ?? ""));
                  setTab("plans");
                }} style={styles.secondaryButton}>
                  <Text style={styles.secondaryText}>Edit</Text>
                </Pressable>
              </View>
            ))}
            {!plans.length && <Text style={styles.meta}>No fee plans created yet.</Text>}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Assign a fee plan to class</Text>
            <View style={styles.choices}>{plans.map((item) => <Pressable key={item._id} onPress={() => setSelectedPlan(item._id)}><Text style={[styles.choice, selectedPlan === item._id && styles.choiceActive]}>{item.title} · {money(item.totalAmount ?? item.amount)}</Text></Pressable>)}</View>
            <Pressable disabled={saving || !plans.length} onPress={() => void assignPlan()} style={[styles.primaryButton, (saving || !plans.length) && styles.disabled]}><Text style={styles.primaryText}>Assign to selected class</Text></Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Assign fee to an individual student</Text>
            <Text style={styles.meta}>Choose a fee plan, load active students in its class, then assign the fee and generate the student&apos;s invoice.</Text>
            <View style={styles.choices}>
              {plans.map((item) => (
                <Pressable key={item._id} onPress={() => { setSelectedPlan(item._id); setAssignableStudents([]); setSelectedStudentId(""); }}>
                  <Text style={[styles.choice, selectedPlan === item._id && styles.choiceActive]}>{item.title} · {money(item.totalAmount ?? item.amount)}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable disabled={loadingStudents || !selectedPlan} onPress={() => void loadAssignableStudents()} style={[styles.secondaryButton, { marginTop: 12, alignSelf: "flex-start" }, (loadingStudents || !selectedPlan) && styles.disabled]}>
              <Text style={styles.secondaryText}>{loadingStudents ? "Loading students…" : "Load students in this class"}</Text>
            </Pressable>
            {assignableStudents.length > 0 && (
              <>
                <Text style={styles.label}>Find student</Text>
                <TextInput value={studentSearch} onChangeText={setStudentSearch} style={styles.input} placeholder="Search name or admission number" />
                <View style={styles.choices}>
                  {assignableStudents
                    .filter((student) => [student.firstName, student.middleName, student.lastName, student.admissionNumber].filter(Boolean).join(" ").toLowerCase().includes(studentSearch.trim().toLowerCase()))
                    .map((student) => (
                      <Pressable key={student._id} onPress={() => setSelectedStudentId(student._id)}>
                        <Text style={[styles.choice, selectedStudentId === student._id && styles.choiceActive]}>
                          {[student.firstName, student.middleName, student.lastName].filter(Boolean).join(" ")} · {student.admissionNumber || "No admission number"}
                        </Text>
                      </Pressable>
                    ))}
                </View>
                {!!selectedStudentId && <Text style={styles.meta}>Selected: {(() => { const student = assignableStudents.find((item) => item._id === selectedStudentId); return student ? [student.firstName, student.middleName, student.lastName].filter(Boolean).join(" ") : ""; })()}</Text>}
                <Pressable disabled={saving || !selectedStudentId} onPress={() => void assignPlanToStudent()} style={[styles.primaryButton, (saving || !selectedStudentId) && styles.disabled]}>
                  <Text style={styles.primaryText}>{saving ? "Assigning…" : "Assign fee to selected student"}</Text>
                </Pressable>
              </>
            )}
          </View>
        </>
      )}

      {tab === "invoices" && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Invoice summary</Text>
          <View style={styles.summaryGrid}>
            <View style={styles.summaryCard}><Text style={styles.summaryLabel}>Billed</Text><Text style={styles.summaryValue}>{money(invoiceTotals.billed)}</Text></View>
            <View style={styles.summaryCard}><Text style={styles.summaryLabel}>Collected</Text><Text style={styles.summaryValue}>{money(invoiceTotals.paid)}</Text></View>
            <View style={styles.summaryCard}><Text style={styles.summaryLabel}>Outstanding</Text><Text style={styles.summaryValue}>{money(invoiceTotals.outstanding)}</Text></View>
          </View>
          <TextInput value={invoiceSearch} onChangeText={setInvoiceSearch} style={styles.input} placeholder="Search student, invoice number or fee title" />
          <View style={styles.choices}>
            {(["all", "paid", "partial", "unpaid"] as const).map((item) => (
              <Pressable key={item} onPress={() => setInvoiceFilter(item)}>
                <Text style={[styles.choice, invoiceFilter === item && styles.choiceActive]}>{item.toUpperCase()} ({invoiceCounts[item]})</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.sectionTitle}>Generated invoices ({filteredInvoices.length})</Text>
          {filteredInvoices.map((invoice) => (
            <View key={invoice._id} style={styles.card}>
              <Text style={styles.cardTitle}>{invoice.invoiceNumber || invoice.title || "School invoice"}</Text>
              <Text style={styles.meta}>{typeof invoice.studentId === "object" ? [invoice.studentId.firstName, invoice.studentId.middleName, invoice.studentId.lastName].filter(Boolean).join(" ") : "Student"}</Text>
              <View style={styles.row}><Text style={styles.meta}>Total</Text><Text style={styles.amount}>{money(invoice.totalAmount ?? invoice.amount)}</Text></View>
              <View style={styles.row}><Text style={styles.meta}>Paid</Text><Text style={styles.amount}>{money(invoice.amountPaid)}</Text></View>
              <View style={styles.row}><Text style={styles.meta}>Balance</Text><Text style={styles.amount}>{money(invoice.balance ?? (Number(invoice.totalAmount ?? invoice.amount ?? 0) - Number(invoice.amountPaid ?? 0)))}</Text></View>
              <Text style={styles.status}>{invoice.status || "pending"}</Text>
              {!!invoice.dueDate && <Text style={styles.meta}>Due {new Date(invoice.dueDate).toLocaleDateString()}</Text>}
              <Pressable disabled={loadingInvoiceId === invoice._id} onPress={() => void viewInvoiceDetails(invoice)} style={[styles.secondaryButton, { marginTop: 10 }, loadingInvoiceId === invoice._id && styles.disabled]}>
                <Text style={styles.secondaryText}>{loadingInvoiceId === invoice._id ? "Loading details…" : "View invoice details"}</Text>
              </Pressable>
            </View>
          ))}
          {!filteredInvoices.length && <Text style={styles.meta}>{invoices.length ? "No invoices match your search or selected status." : "No invoices have been generated yet. Assign a fee plan to a class to create student invoices."}</Text>}
          {invoiceDetail && <View style={styles.card}>
            <View style={styles.row}><Text style={styles.sectionTitle}>Invoice details</Text><Pressable onPress={() => setInvoiceDetail(null)}><Text style={styles.cancelText}>Close</Text></Pressable></View>
            {Object.entries(invoiceDetail).filter(([key, value]) => !["_id", "__v", "createdAt", "updatedAt", "studentId", "classId", "sessionId", "termId"].includes(key) && (typeof value !== "object" || value === null)).map(([key, value]) => (
              <View key={key} style={styles.row}><Text style={styles.meta}>{key.replace(/([A-Z])/g, " $1").replace(/^./, (char) => char.toUpperCase())}</Text><Text style={styles.amount}>{String(value ?? "—")}</Text></View>
            ))}
            {(() => {
              const student = invoiceDetail.student && typeof invoiceDetail.student === "object" ? invoiceDetail.student as Record<string, unknown> : invoiceDetail.studentId && typeof invoiceDetail.studentId === "object" ? invoiceDetail.studentId as Record<string, unknown> : null;
              return student ? <><Text style={styles.label}>Student</Text><Text style={styles.cardTitle}>{[student.firstName, student.middleName, student.lastName].filter(Boolean).join(" ") || "Student"}</Text><Text style={styles.meta}>Admission number: {String(student.admissionNumber ?? "—")}</Text></> : null;
            })()}
            {(["classId", "sessionId", "termId"] as const).map((key) => {
              const value = invoiceDetail[key];
              const label = key === "classId" ? "Class" : key === "sessionId" ? "Session" : "Term";
              const display = value && typeof value === "object" ? String((value as Record<string, unknown>).name ?? "—") : String(value ?? "—");
              return <View key={key} style={styles.row}><Text style={styles.meta}>{label}</Text><Text style={styles.amount}>{display}</Text></View>;
            })}
          </View>}
        </View>
      )}

      {tab === "payments" && (
        <View style={styles.section}>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Record manual payment</Text>
            <Text style={styles.meta}>Follow the same steps as the web portal: select class, student, outstanding fee, amount and payment method.</Text>
            <Text style={styles.label}>Find class</Text>
            <TextInput
              value={paymentClassSearch}
              onChangeText={setPaymentClassSearch}
              style={styles.input}
              placeholder="Search class name…"
              autoCapitalize="none"
            />
            <View style={styles.choices}>
              {classes
                .filter((item) => String(item.name || "").toLowerCase().includes(paymentClassSearch.trim().toLowerCase()))
                .map((item) => <Pressable key={item._id} disabled={saving || loadingPaymentStudents} onPress={() => void loadPaymentStudents(item._id)}><Text style={[styles.choice, paymentClassId === item._id && styles.choiceActive]}>{item.name}</Text></Pressable>)}
            </View>
            <Text style={styles.label}>Find student</Text>
            <TextInput
              value={paymentStudentSearch}
              onChangeText={setPaymentStudentSearch}
              style={styles.input}
              placeholder="Search student name or admission number…"
              autoCapitalize="none"
            />
            {loadingPaymentStudents ? <ActivityIndicator color="#0B6E99" /> : paymentStudents.length ? (
              <View style={styles.choices}>{paymentStudents
                .filter((student) => [student.firstName, student.middleName, student.lastName, student.admissionNumber]
                  .filter(Boolean).join(" ").toLowerCase().includes(paymentStudentSearch.trim().toLowerCase()))
                .map((student) => <Pressable key={student._id} disabled={saving || loadingPaymentFees} onPress={() => void loadPaymentStudentFees(student._id)}><Text style={[styles.choice, paymentStudentId === student._id && styles.choiceActive]}>{[student.firstName, student.middleName, student.lastName].filter(Boolean).join(" ")} · {student.admissionNumber || "No admission number"}</Text></Pressable>)}</View>
            ) : <Text style={styles.meta}>{paymentClassId ? "No students found in this class." : "Search for a class and select it first."}</Text>}
            {!loadingPaymentStudents && paymentStudents.length > 0 && !paymentStudents.some((student) => [student.firstName, student.middleName, student.lastName, student.admissionNumber].filter(Boolean).join(" ").toLowerCase().includes(paymentStudentSearch.trim().toLowerCase())) && (
              <Text style={styles.meta}>No students match that name or admission number.</Text>
            )}
            <Text style={styles.label}>Outstanding fee · {sessions.find((item) => item._id === sessionId)?.name || "Session not selected"} · {terms.find((item) => item._id === termId)?.name || "Term not selected"}</Text>
            {loadingPaymentFees ? <ActivityIndicator color="#0B6E99" /> : paymentStudentId ? (
              paymentStudentFees.length ? paymentStudentFees.map((fee) => <Pressable key={fee._id} disabled={saving} onPress={() => { setSelectedFee(fee); setPaymentAmount(String(fee.balance ?? fee.amountExpected ?? "")); }} style={[styles.planRow, selectedFee?._id === fee._id && styles.selectedRow]}>
                <View style={{ flex: 1 }}><Text style={styles.cardTitle}>{fee.title || "School fee"}</Text><Text style={styles.meta}>Paid: {money(fee.amountPaid)} · Balance: {money(fee.balance ?? fee.amountExpected)}</Text></View>
                <Text style={styles.secondaryText}>{selectedFee?._id === fee._id ? "Selected" : "Select"}</Text>
              </Pressable>) : <Text style={styles.meta}>No outstanding fees for this student in the selected academic term.</Text>
            ) : <Text style={styles.meta}>Select a student to load their outstanding fees.</Text>}
            {selectedFee && (
              <>
                <Text style={styles.label}>Outstanding balance</Text>
                <Text style={styles.amount}>{money(selectedFee.balance ?? selectedFee.amountExpected)}</Text>
                <Text style={styles.label}>Payment amount</Text>
                <TextInput value={paymentAmount} onChangeText={setPaymentAmount} keyboardType="decimal-pad" style={styles.input} placeholder="Enter amount" />
                <Text style={styles.meta}>Amount cannot exceed the outstanding balance of {money(selectedFee.balance ?? selectedFee.amountExpected)}.</Text>
                <Text style={styles.label}>Payment method</Text>
                <View style={styles.choices}>{(["cash", "bank_transfer", "pos"] as const).map((item) => <Pressable key={item} onPress={() => setPaymentMethod(item)}><Text style={[styles.choice, paymentMethod === item && styles.choiceActive]}>{item.replace("_", " ")}</Text></Pressable>)}</View>
                <Pressable disabled={saving || !paymentAmount} onPress={() => void recordPayment()} style={[styles.primaryButton, (saving || !paymentAmount) && styles.disabled]}><Text style={styles.primaryText}>{saving ? "Recording…" : "Record payment"}</Text></Pressable>
                <Pressable disabled={saving} onPress={() => { setSelectedFee(null); setPaymentAmount(""); }} style={styles.cancel}><Text style={styles.cancelText}>Cancel selected fee</Text></Pressable>
              </>
            )}
          </View>
          <Text style={styles.sectionTitle}>Payment summary</Text>
          <View style={styles.summaryGrid}>
            <View style={styles.summaryCard}><Text style={styles.summaryLabel}>Payment records</Text><Text style={styles.summaryValue}>{paymentTotals.records}</Text></View>
            <View style={styles.summaryCard}><Text style={styles.summaryLabel}>Confirmed collected</Text><Text style={styles.summaryValue}>{money(paymentTotals.successful)}</Text></View>
            <View style={styles.summaryCard}><Text style={styles.summaryLabel}>Awaiting confirmation</Text><Text style={styles.summaryValue}>{paymentTotals.pending}</Text></View>
          </View>
          <Text style={styles.sectionTitle}>Payment history ({filteredPayments.length})</Text>
          <TextInput value={paymentSearch} onChangeText={setPaymentSearch} style={styles.input} placeholder="Search student, method or status" />
          <View style={styles.choices}>
            {["all", ...Array.from(new Set(payments.map((item) => String(item.status || "unknown").toLowerCase())))].map((item) => <Pressable key={item} onPress={() => setPaymentStatusFilter(item)}><Text style={[styles.choice, paymentStatusFilter === item && styles.choiceActive]}>{item.replace("_", " ").toUpperCase()}</Text></Pressable>)}
          </View>
          {filteredPayments.map((payment) => (
            <View key={payment._id} style={styles.card}>
              <Text style={styles.cardTitle}>{typeof payment.studentId === "object" ? [payment.studentId.firstName, payment.studentId.middleName, payment.studentId.lastName].filter(Boolean).join(" ") : "Student payment"}</Text>
              <View style={styles.row}><Text style={styles.meta}>Amount</Text><Text style={styles.amount}>{money(payment.amount)}</Text></View>
              <Text style={styles.meta}>{payment.method || "Payment"} · {payment.status || "unknown"}</Text>
              {!!payment.createdAt && <Text style={styles.meta}>{new Date(payment.createdAt).toLocaleString()}</Text>}
              <Pressable onPress={() => setExpandedPaymentId((current) => current === payment._id ? "" : payment._id)} style={[styles.secondaryButton, { marginTop: 10 }]}><Text style={styles.secondaryText}>{expandedPaymentId === payment._id ? "Hide payment details" : "View payment details"}</Text></Pressable>
              {expandedPaymentId === payment._id && <View style={{ marginTop: 8 }}><Text style={styles.meta}>Student: {payment.studentName || "Student"}</Text><Text style={styles.meta}>Reference: {payment.reference || "—"}</Text></View>}
              {payment.status === "success" && <Pressable disabled={saving} onPress={() => void cancelPayment(payment)} style={[styles.cancel, saving && styles.disabled]}><Text style={styles.cancelText}>Cancel payment</Text></Pressable>}
            </View>
          ))}
          {!filteredPayments.length && <Text style={styles.meta}>No payment records match this filter.</Text>}
        </View>
      )}

      {tab === "receipts" && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Issued payment receipts ({receipts.length})</Text>
          {receipts.map((receipt) => (
            <View key={receipt._id} style={styles.card}>
              <Text style={styles.cardTitle}>{receipt.receiptNumber || "Payment receipt"}</Text>
              <Text style={styles.meta}>{[receipt.studentId?.firstName, receipt.studentId?.middleName, receipt.studentId?.lastName, receipt.studentId?.admissionNumber].filter(Boolean).join(" · ")}</Text>
              <View style={styles.row}><Text style={styles.meta}>Amount received</Text><Text style={styles.amount}>{money(receipt.amount ?? receipt.amountPaid)}</Text></View>
              <Text style={styles.meta}>{receipt.title || "School fees"} · {receipt.method || "Payment"} · {receipt.createdAt ? new Date(receipt.createdAt).toLocaleDateString() : ""}</Text>
              <View style={styles.inlineActions}>
                <Pressable disabled={loadingReceiptId === receipt._id} onPress={() => void viewReceiptDetails(receipt)} style={styles.secondaryButton}>
                  <Text style={styles.secondaryText}>{loadingReceiptId === receipt._id ? "Loading…" : "View receipt details"}</Text>
                </Pressable>
                <Pressable disabled={Boolean(sharingReceipt)} onPress={() => void shareReceipt(receipt)} style={styles.secondaryButton}>
                  <Text style={styles.secondaryText}>{sharingReceipt === receipt._id ? "Preparing PDF…" : "Print / share receipt"}</Text>
                </Pressable>
              </View>
            </View>
          ))}
          {!receipts.length && <Text style={styles.meta}>No successful receipts have been issued yet.</Text>}
          {receiptDetail && <View style={styles.card}>
            <View style={styles.row}><Text style={styles.sectionTitle}>Receipt details</Text><Pressable onPress={() => setReceiptDetail(null)}><Text style={styles.cancelText}>Close</Text></Pressable></View>
            <Text style={styles.cardTitle}>{String(receiptDetail.receiptNumber || "Payment receipt")}</Text>
            {(() => {
              const student = receiptDetail.student && typeof receiptDetail.student === "object" ? receiptDetail.student as Record<string, unknown> : {};
              const payment = receiptDetail.payment && typeof receiptDetail.payment === "object" ? receiptDetail.payment as Record<string, unknown> : {};
              const school = receiptDetail.school && typeof receiptDetail.school === "object" ? receiptDetail.school as Record<string, unknown> : {};
              return <>
                <Text style={styles.meta}>School: {String(school.name || "—")}</Text>
                <Text style={styles.meta}>Student: {[student.firstName, student.middleName, student.lastName].filter(Boolean).join(" ") || "—"}</Text>
                <Text style={styles.meta}>Admission number: {String(student.admissionNumber || "—")}</Text>
                <Text style={styles.meta}>Purpose: {String(receiptDetail.title || "School fees")}</Text>
                <Text style={styles.meta}>Amount: {money(receiptDetail.amount ?? receiptDetail.amountPaid)}</Text>
                <Text style={styles.meta}>Total fee: {money(receiptDetail.totalAmount)} · Balance: {money(receiptDetail.balance)}</Text>
                <Text style={styles.meta}>Method: {String(receiptDetail.method || "—")} · Status: {String(receiptDetail.status || "—")}</Text>
                <Text style={styles.meta}>Session / term: {String(receiptDetail.session || "—")} / {String(receiptDetail.term || "—")}</Text>
                <Text style={styles.meta}>Reference: {String(receiptDetail.reference || payment.reference || "—")}</Text>
                <Text style={styles.meta}>Issued: {receiptDetail.issuedAt || receiptDetail.createdAt ? new Date(String(receiptDetail.issuedAt || receiptDetail.createdAt)).toLocaleString() : "—"}</Text>
              </>;
            })()}
          </View>}
        </View>
      )}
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
  title: { color: "#142B3A", fontSize: 26, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  tabs: { flexDirection: "row", gap: 7, marginTop: 20 },
  tab: { color: "#64748B", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingHorizontal: 13, paddingVertical: 9, textTransform: "capitalize", fontSize: 11, fontWeight: "800" },
  tabActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 15, marginTop: 12 },
  section: { marginTop: 20 },
  sectionTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900", marginBottom: 8 },
  summaryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginBottom: 12 },
  summaryCard: { flexGrow: 1, minWidth: "30%", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 10, padding: 11 },
  summaryLabel: { color: "#64748B", fontSize: 9, fontWeight: "700" },
  summaryValue: { color: "#0B6E99", fontSize: 13, fontWeight: "900", marginTop: 6 },
  label: { color: "#475569", fontSize: 11, fontWeight: "800", marginTop: 12, marginBottom: 7 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 12 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  choice: { color: "#475569", backgroundColor: "#F1F5F9", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7, fontSize: 10, fontWeight: "800", textTransform: "capitalize" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA" },
  primaryButton: { backgroundColor: "#0B6E99", borderRadius: 9, padding: 13, alignItems: "center", marginTop: 15 },
  primaryText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  secondaryButton: { backgroundColor: "#E4F4FA", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 9 },
  secondaryText: { color: "#075985", fontSize: 10, fontWeight: "900" },
  inlineActions: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 13 },
  cardTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  planRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#EEF2F6" },
  selectedRow: { backgroundColor: "#EAF7FC", borderRadius: 8, paddingHorizontal: 8 },
  meta: { color: "#64748B", fontSize: 10, marginTop: 6 },
  row: { flexDirection: "row", justifyContent: "space-between", marginTop: 9 },
  amount: { color: "#1E293B", fontSize: 11, fontWeight: "900" },
  status: { color: "#0B6E99", textTransform: "capitalize", fontSize: 10, fontWeight: "900", marginTop: 8 },
  cancel: { alignSelf: "center", padding: 10 },
  cancelText: { color: "#64748B", fontSize: 11, fontWeight: "800" },
  cancelPaymentButton: { alignSelf: "flex-start", borderWidth: 1, borderColor: "#FECACA", backgroundColor: "#FEF2F2", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, marginTop: 10 },
  cancelPaymentText: { color: "#B91C1C", fontSize: 10, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
