import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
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

  const load = useCallback(async (manual = false) => {
    if (!user?.id) return;
    manual ? setRefreshing(true) : setLoading(true);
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
