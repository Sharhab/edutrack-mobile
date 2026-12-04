import { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type Tenant = {
  _id: string;
  name: string;
  slug?: string;
  email?: string;
  isActive?: boolean;
  plan?: string;
  billingCycle?: string;
  subscriptionStatus?: string;
  billingStatus?: string;
  subscriptionExpiresAt?: string;
  trialEndsAt?: string;
};

type AdminAccount = { _id: string; firstName?: string; lastName?: string; email?: string; isActive?: boolean; lastLogin?: string };
type AdminCredentials = { schoolName: string; admin: { _id: string; name: string; email: string }; temporaryPassword: string; mustChangePassword: boolean };

type TenantForm = {
  plan: "starter" | "growth" | "premium";
  billingCycle: "monthly" | "quarterly" | "yearly";
  subscriptionStatus: "trial" | "active" | "inactive" | "pending" | "past_due" | "expired" | "cancelled";
  expiryDate: string;
  trialEndsAt: string;
  isActive: boolean;
};

const dateOnly = (value?: string) => value ? new Date(value).toISOString().slice(0, 10) : "";

export function SuperAdminSchoolsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [schools, setSchools] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [selected, setSelected] = useState<Tenant | null>(null);
  const [form, setForm] = useState<TenantForm>({
    plan: "starter", billingCycle: "monthly", subscriptionStatus: "pending",
    expiryDate: "", trialEndsAt: "", isActive: false,
  });
  const [saving, setSaving] = useState(false);
  const [adminSchool, setAdminSchool] = useState<Tenant | null>(null);
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(false);
  const [resettingAdminId, setResettingAdminId] = useState("");
  const [adminCredentials, setAdminCredentials] = useState<AdminCredentials | null>(null);

  const load = useCallback(async (manual = false) => {
    if (!user?.id) return;
    if (manual) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      setSchools(await apiRequest<Tenant[]>("/super-admin/tenants", { token }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load schools.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  function openManage(school: Tenant) {
    setSelected(school);
    setForm({
      plan: (["starter", "growth", "premium"].includes(String(school.plan)) ? school.plan : "starter") as TenantForm["plan"],
      billingCycle: (["monthly", "quarterly", "yearly"].includes(String(school.billingCycle)) ? school.billingCycle : "monthly") as TenantForm["billingCycle"],
      subscriptionStatus: (["trial", "active", "inactive", "pending", "past_due", "expired", "cancelled"].includes(String(school.subscriptionStatus)) ? school.subscriptionStatus : "pending") as TenantForm["subscriptionStatus"],
      expiryDate: dateOnly(school.subscriptionExpiresAt),
      trialEndsAt: dateOnly(school.trialEndsAt),
      isActive: Boolean(school.isActive),
    });
    setError("");
    setMessage("");
  }

  async function saveTenantControl() {
    if (!selected) return;
    if (form.subscriptionStatus === "active" && !form.expiryDate) {
      setError("Enter a paid subscription expiry date before activating this school.");
      return;
    }
    if (form.subscriptionStatus === "trial" && !form.trialEndsAt) {
      setError("Enter a trial end date before activating a trial.");
      return;
    }
    setSaving(true); setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const expiryDate = form.expiryDate ? new Date(`${form.expiryDate}T23:59:59.000Z`).toISOString() : null;
      const trialEndsAt = form.trialEndsAt ? new Date(`${form.trialEndsAt}T23:59:59.000Z`).toISOString() : null;
      await apiRequest(`/super-admin/tenants/${selected._id}/control`, {
        method: "PATCH", token,
        body: {
          plan: form.plan,
          billingCycle: form.billingCycle,
          subscriptionStatus: form.subscriptionStatus,
          expiryDate,
          trialEndsAt,
          isActive: form.isActive,
        },
      });
      setMessage("School subscription and access controls updated.");
      setSelected(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update school controls.");
    } finally {
      setSaving(false);
    }
  }


  async function openAdmins(school: Tenant) {
    setAdminSchool(school); setAdmins([]); setAdminCredentials(null); setMessage("");
    setLoadingAdmins(true); setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      setAdmins(await apiRequest<AdminAccount[]>(`/super-admin/tenants/${encodeURIComponent(school._id)}/admins`, { token }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load school administrators.");
    } finally {
      setLoadingAdmins(false);
    }
  }

  function confirmAdminPasswordReset(admin: AdminAccount) {
    if (!adminSchool) return;
    Alert.alert(
      "Reset school administrator password?",
      `A new temporary password will be generated for ${admin.email || "this administrator"} and the current password will stop working.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Reset password", style: "destructive", onPress: () => { void resetAdminPassword(admin); } },
      ],
    );
  }

  async function resetAdminPassword(admin: AdminAccount) {
    if (!adminSchool) return;
    setResettingAdminId(admin._id); setError(""); setMessage(""); setAdminCredentials(null);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<AdminCredentials>(
        `/super-admin/tenants/${encodeURIComponent(adminSchool._id)}/admins/${encodeURIComponent(admin._id)}/reset-password`,
        { method: "POST", token },
      );
      setAdminCredentials(result);
      setMessage("Administrator password reset. Deliver the temporary credentials privately.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to reset administrator password.");
    } finally {
      setResettingAdminId("");
    }
  }

  async function shareAdminWhatsApp() {
    if (!adminCredentials) return;
    const text = [
      "EduTrack School Administrator Login",
      `School: ${adminCredentials.schoolName}`,
      `Administrator: ${adminCredentials.admin.name}`,
      `Email: ${adminCredentials.admin.email}`,
      `Temporary password: ${adminCredentials.temporaryPassword}`,
      "Change this temporary password immediately after signing in.",
    ].join("\n");
    try { await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`); }
    catch { setError("Unable to open WhatsApp sharing."); }
  }

  async function shareAdminPdf() {
    if (!adminCredentials) return;
    const safe = (value: string) => value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial;padding:25px;color:#172b3a}.slip{border:1px solid #cbd5e1;border-radius:12px;padding:25px}.brand{color:#0b6e99;font-weight:bold}.line{display:flex;justify-content:space-between;border-bottom:1px solid #e2e8f0;padding:13px 0}.label{color:#64748b}.value{font-weight:bold}.note{color:#9a3412;font-size:11px;margin-top:20px}</style></head><body><main class="slip"><div class="brand">EduTrack</div><h2>School Administrator Login Slip</h2><p>${safe(adminCredentials.schoolName)}</p><div class="line"><span class="label">Administrator</span><strong class="value">${safe(adminCredentials.admin.name)}</strong></div><div class="line"><span class="label">Email</span><strong class="value">${safe(adminCredentials.admin.email)}</strong></div><div class="line"><span class="label">Temporary password</span><strong class="value">${safe(adminCredentials.temporaryPassword)}</strong></div><p class="note">Keep this slip private. Change the temporary password immediately after signing in.</p></main></body></html>`;
    try {
      const file = await Print.printToFileAsync({ html });
      if (!await Sharing.isAvailableAsync()) throw new Error("Sharing is not available on this device.");
      await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: "Print or share administrator login slip", UTI: "com.adobe.pdf" });
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to create administrator login slip."); }
  }

  const active = schools.filter((school) => school.isActive).length;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
    >
      <Text style={styles.brand}>EduTrack · Super Admin</Text>
      <Text style={styles.title}>Schools and tenants</Text>
      <Text style={styles.subtitle}>Monitor registered school portals and manage plan, trial, expiry and access controls.</Text>
      <View style={styles.summary}>
        <View style={styles.summaryCard}><Text style={styles.number}>{schools.length}</Text><Text style={styles.summaryLabel}>Total schools</Text></View>
        <View style={styles.summaryCard}><Text style={styles.number}>{active}</Text><Text style={styles.summaryLabel}>Active schools</Text></View>
        <View style={styles.summaryCard}><Text style={styles.number}>{schools.length - active}</Text><Text style={styles.summaryLabel}>Inactive schools</Text></View>
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : schools.map((school) => (
        <View key={school._id} style={styles.card}>
          <View style={styles.cardTop}>
            <Text style={styles.schoolName}>{school.name}</Text>
            <Text style={[styles.status, school.isActive ? styles.active : styles.inactive]}>{school.isActive ? "Active" : "Inactive"}</Text>
          </View>
          <Text style={styles.slug}>{school.slug ? `${school.slug}.edutrack.cloud` : "Portal slug not set"}</Text>
          {!!school.email && <Text style={styles.meta}>{school.email}</Text>}
          <View style={styles.details}>
            <Text style={styles.detail}>{String(school.plan ?? "No plan")}</Text>
            <Text style={styles.detail}>{String(school.subscriptionStatus ?? school.billingStatus ?? "Status unavailable")}</Text>
          </View>
          {!!school.subscriptionExpiresAt && <Text style={styles.meta}>Subscription expires {new Date(school.subscriptionExpiresAt).toLocaleDateString()}</Text>}
          <Pressable onPress={() => openManage(school)} style={styles.manageButton}><Text style={styles.manageText}>Manage school access & plan</Text></Pressable>
          <Pressable onPress={() => router.push(`/(super-admin)/schools/${school._id}/admins` as never)} style={styles.adminButton}><Text style={styles.adminButtonText}>School administrators & password resets</Text></Pressable>
          <Pressable onPress={() => void openAdmins(school)} style={styles.adminButton}><Text style={styles.adminButtonText}>School administrators & password reset</Text></Pressable>
        </View>
      ))}
      {!loading && !schools.length && !error && <View style={styles.card}><Text style={styles.schoolName}>No schools found</Text></View>}

      <Modal visible={Boolean(selected)} animationType="slide" onRequestClose={() => setSelected(null)}>
        <ScrollView style={styles.modal} contentContainerStyle={styles.modalContent}>
          <Text style={styles.brand}>EduTrack · Super Admin</Text>
          <Text style={styles.title}>Manage school</Text>
          <Text style={styles.subtitle}>{selected?.name}</Text>
          {!!error && <Text style={styles.error}>{error}</Text>}
          <Text style={styles.label}>Subscription plan</Text>
          <View style={styles.choices}>{(["starter", "growth", "premium"] as const).map((v) => <Pressable key={v} onPress={() => setForm((s) => ({ ...s, plan: v }))}><Text style={[styles.choice, form.plan === v && styles.choiceActive]}>{v}</Text></Pressable>)}</View>
          <Text style={styles.label}>Billing cycle</Text>
          <View style={styles.choices}>{(["monthly", "quarterly", "yearly"] as const).map((v) => <Pressable key={v} onPress={() => setForm((s) => ({ ...s, billingCycle: v }))}><Text style={[styles.choice, form.billingCycle === v && styles.choiceActive]}>{v}</Text></Pressable>)}</View>
          <Text style={styles.label}>Subscription status</Text>
          <View style={styles.choices}>{(["trial", "active", "pending", "past_due", "expired", "cancelled", "inactive"] as const).map((v) => <Pressable key={v} onPress={() => setForm((s) => ({ ...s, subscriptionStatus: v }))}><Text style={[styles.choice, form.subscriptionStatus === v && styles.choiceActive]}>{v.replace("_", " ")}</Text></Pressable>)}</View>
          <Text style={styles.label}>Paid expiry date (YYYY-MM-DD)</Text>
          <TextInput value={form.expiryDate} onChangeText={(v) => setForm((s) => ({ ...s, expiryDate: v }))} style={styles.input} placeholder="2027-12-31" />
          <Text style={styles.label}>Trial end date (YYYY-MM-DD)</Text>
          <TextInput value={form.trialEndsAt} onChangeText={(v) => setForm((s) => ({ ...s, trialEndsAt: v }))} style={styles.input} placeholder="2027-01-31" />
          <Pressable onPress={() => setForm((s) => ({ ...s, isActive: !s.isActive }))} style={styles.toggle}>
            <Text style={styles.toggleText}>School access: {form.isActive ? "Enabled" : "Disabled"} · Tap to change</Text>
          </Pressable>
          <Text style={styles.hint}>The API enforces valid future expiry dates and will reject access activation for expired or blocked subscriptions.</Text>
          <Pressable disabled={saving} onPress={() => void saveTenantControl()} style={[styles.saveButton, saving && styles.disabled]}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>Save school controls</Text>}
          </Pressable>
          <Pressable onPress={() => setSelected(null)} style={styles.cancelButton}><Text style={styles.cancelText}>Cancel</Text></Pressable>
        </ScrollView>
      </Modal>

      <Modal visible={Boolean(adminSchool)} animationType="slide" onRequestClose={() => setAdminSchool(null)}>
        <ScrollView style={styles.modal} contentContainerStyle={styles.modalContent}>
          <Text style={styles.brand}>EduTrack · Super Admin</Text>
          <Text style={styles.title}>School administrator accounts</Text>
          <Text style={styles.subtitle}>{adminSchool?.name}</Text>
          {!!error && <Text style={styles.error}>{error}</Text>}
          {!!message && <Text style={styles.success}>{message}</Text>}
          {loadingAdmins ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 25 }} /> : admins.map((admin) => (
            <View key={admin._id} style={styles.adminCard}>
              <Text style={styles.adminName}>{[admin.firstName, admin.lastName].filter(Boolean).join(" ") || "School administrator"}</Text>
              <Text style={styles.meta}>{admin.email}</Text>
              <Text style={styles.meta}>Account: {admin.isActive ? "Active" : "Inactive"} · Last login: {admin.lastLogin ? new Date(admin.lastLogin).toLocaleDateString() : "Not recorded"}</Text>
              <Pressable disabled={Boolean(resettingAdminId) || !admin.isActive} onPress={() => confirmAdminPasswordReset(admin)} style={[styles.resetButton, (!admin.isActive || Boolean(resettingAdminId)) && styles.disabled]}>
                <Text style={styles.resetText}>{resettingAdminId === admin._id ? "Resetting…" : "Generate new temporary password"}</Text>
              </Pressable>
            </View>
          ))}
          {!loadingAdmins && !admins.length && <Text style={styles.meta}>No school administrator accounts found.</Text>}
          {adminCredentials && (
            <View style={styles.credentialsCard}>
              <Text style={styles.adminName}>New temporary credentials</Text>
              <Text style={styles.meta}>{adminCredentials.schoolName} · {adminCredentials.admin.name}</Text>
              <Text style={styles.credential}>Email: {adminCredentials.admin.email}</Text>
              <Text style={styles.credential}>Temporary password: {adminCredentials.temporaryPassword}</Text>
              <Text style={styles.hint}>The administrator must change this password after signing in.</Text>
              <View style={styles.credentialActions}>
                <Pressable onPress={() => void shareAdminWhatsApp()} style={styles.shareButton}><Text style={styles.shareText}>Share via WhatsApp</Text></Pressable>
                <Pressable onPress={() => void shareAdminPdf()} style={styles.shareButton}><Text style={styles.shareText}>Print / share PDF</Text></Pressable>
              </View>
            </View>
          )}
          <Pressable onPress={() => setAdminSchool(null)} style={styles.cancelButton}><Text style={styles.cancelText}>Close</Text></Pressable>
        </ScrollView>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  summary: { flexDirection: "row", gap: 8, marginTop: 20 },
  summaryCard: { flex: 1, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 12 },
  number: { color: "#0B6E99", fontSize: 22, fontWeight: "900" },
  summaryLabel: { color: "#64748B", fontSize: 10, marginTop: 5, fontWeight: "700" },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 14, padding: 15, marginTop: 12 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  schoolName: { color: "#1E293B", fontSize: 14, fontWeight: "900", flex: 1 },
  status: { overflow: "hidden", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6, fontSize: 10, fontWeight: "900", marginLeft: 8 },
  active: { color: "#166534", backgroundColor: "#DCFCE7" },
  inactive: { color: "#991B1B", backgroundColor: "#FEE2E2" },
  slug: { color: "#0B6E99", fontSize: 12, fontWeight: "700", marginTop: 8 },
  meta: { color: "#94A3B8", fontSize: 11, marginTop: 6 },
  details: { flexDirection: "row", gap: 8, marginTop: 12 },
  detail: { color: "#475569", backgroundColor: "#F1F5F9", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6, fontSize: 10, textTransform: "capitalize" },
  adminButton: { backgroundColor: "#EAF2FF", borderRadius: 9, padding: 12, alignItems: "center", marginTop: 8 },
  adminButtonText: { color: "#1D4ED8", fontSize: 11, fontWeight: "900" },
  adminCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 12 },
  adminName: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  resetButton: { backgroundColor: "#FFF1F0", borderRadius: 9, padding: 11, alignItems: "center", marginTop: 10 },
  resetText: { color: "#B91C1C", fontSize: 10, fontWeight: "900" },
  credentialsCard: { backgroundColor: "#DCFCE7", borderRadius: 12, padding: 14, marginTop: 15 },
  credential: { color: "#14532D", fontSize: 12, fontWeight: "900", marginTop: 8 },
  credentialActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  shareButton: { backgroundColor: "#166534", borderRadius: 8, paddingHorizontal: 11, paddingVertical: 8 },
  shareText: { color: "#FFFFFF", fontSize: 10, fontWeight: "900" },
  manageButton: { backgroundColor: "#DFF2FA", borderRadius: 9, padding: 12, alignItems: "center", marginTop: 13 },
  manageText: { color: "#075985", fontSize: 11, fontWeight: "900" },
  adminButton: { borderWidth: 1, borderColor: "#0B6E99", borderRadius: 9, padding: 11, alignItems: "center", marginTop: 8 },
  adminButtonText: { color: "#0B6E99", fontSize: 10, fontWeight: "900" },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", padding: 10, borderRadius: 9, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", padding: 10, borderRadius: 9, marginTop: 14, fontSize: 12 },
  modal: { flex: 1, backgroundColor: "#F3F7FB" },
  modalContent: { padding: 20, paddingTop: 60, paddingBottom: 45 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 17, marginBottom: 7 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9, fontSize: 10, fontWeight: "800", textTransform: "capitalize" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 12, color: "#1E293B", fontSize: 13 },
  toggle: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 14, marginTop: 18 },
  toggleText: { color: "#334155", fontSize: 12, fontWeight: "900" },
  hint: { color: "#829AB1", fontSize: 11, lineHeight: 17, marginTop: 12 },
  saveButton: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 15, alignItems: "center", marginTop: 22 },
  saveText: { color: "#FFFFFF", fontWeight: "900" },
  cancelButton: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 11, padding: 14, alignItems: "center", marginTop: 10 },
  cancelText: { color: "#475569", fontWeight: "800" },
  disabled: { opacity: 0.55 },
});
