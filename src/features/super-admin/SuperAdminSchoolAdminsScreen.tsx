import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";
import { useAuth } from "@/contexts/AuthContext";

type Admin = { _id: string; firstName?: string; lastName?: string; email: string; isActive?: boolean; lastLogin?: string };
type Issued = { schoolName: string; admin: { _id: string; name: string; email: string }; temporaryPassword: string; mustChangePassword: boolean };

export function SuperAdminSchoolAdminsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [schoolName, setSchoolName] = useState("");
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!user?.id || !id) return;
    setLoading(true); setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [school, rows] = await Promise.all([
        apiRequest<{ name: string }>(`/super-admin/tenants/${encodeURIComponent(id)}`, { token }),
        apiRequest<Admin[]>(`/super-admin/tenants/${encodeURIComponent(id)}/admins`, { token }),
      ]);
      setSchoolName(school.name);
      setAdmins(rows);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load school administrators.");
    } finally { setLoading(false); }
  }, [user?.id, id]);

  useEffect(() => { void load(); }, [load]);

  async function resetPassword(admin: Admin) {
    setBusyId(admin._id); setError(""); setMessage(""); setIssued(null);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<Issued>(
        `/super-admin/tenants/${encodeURIComponent(id)}/admins/${encodeURIComponent(admin._id)}/reset-password`,
        { method: "POST", token },
      );
      setIssued(result);
      setMessage("Temporary password generated. Copy or deliver it securely now; it will not be shown again after leaving this screen.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to reset this administrator's password.");
    } finally { setBusyId(""); }
  }

  async function shareWhatsApp() {
    if (!issued) return;
    const text = [
      "EduTrack School Administrator Password Reset",
      `School: ${issued.schoolName}`,
      `Administrator: ${issued.admin.name}`,
      `Email: ${issued.admin.email}`,
      `Temporary password: ${issued.temporaryPassword}`,
      "Please keep this password private and sign in using the school's portal.",
    ].join("\n");
    try { await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`); }
    catch { setError("Unable to open WhatsApp sharing."); }
  }

  async function sharePdf() {
    if (!issued) return;
    setSharing(true); setError("");
    try {
      const safe = (value: string) => value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial;padding:25px;color:#172b3a}.slip{border:1px solid #cbd5e1;border-radius:12px;padding:25px}.brand{color:#0b6e99;font-weight:bold}.line{border-bottom:1px solid #e2e8f0;padding:13px 0}.label{color:#64748b}.value{font-weight:bold}.note{color:#9a3412;font-size:11px;margin-top:20px}</style></head><body><main class="slip"><div class="brand">EduTrack</div><h2>School Administrator Password Reset</h2><p>${safe(issued.schoolName)}</p><p>${safe(issued.admin.name)}</p><div class="line"><span class="label">Email</span><strong class="value">${safe(issued.admin.email)}</strong></div><div class="line"><span class="label">Temporary password</span><strong class="value">${safe(issued.temporaryPassword)}</strong></div><p class="note">Keep this slip private. Store it securely and do not forward it to unauthorized persons.</p></main></body></html>`;
      const file = await Print.printToFileAsync({ html });
      if (!await Sharing.isAvailableAsync()) throw new Error("Sharing is not available on this device.");
      await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: "Share administrator reset slip", UTI: "com.adobe.pdf" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create password reset slip.");
    } finally { setSharing(false); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Pressable onPress={() => router.back()}><Text style={styles.back}>‹ Back to schools</Text></Pressable>
      <Text style={styles.brand}>EduTrack · Super Admin</Text>
      <Text style={styles.title}>School administrators</Text>
      <Text style={styles.subtitle}>{schoolName || "Manage administrator access"}</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {issued && (
        <View style={styles.issued}>
          <Text style={styles.issuedTitle}>Temporary password — shown once</Text>
          <Text style={styles.issuedName}>{issued.admin.name}</Text>
          <Text style={styles.issuedEmail}>{issued.admin.email}</Text>
          <Text selectable style={styles.password}>{issued.temporaryPassword}</Text>
          <Text style={styles.note}>Deliver this securely to the administrator. The password is not stored in this screen after you leave.</Text>
          <View style={styles.actions}>
            <Pressable onPress={() => void shareWhatsApp()} style={styles.shareButton}><Text style={styles.shareText}>WhatsApp</Text></Pressable>
            <Pressable disabled={sharing} onPress={() => void sharePdf()} style={styles.shareButton}>{sharing ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.shareText}>Print / PDF</Text>}</Pressable>
          </View>
        </View>
      )}
      {loading ? <ActivityIndicator color="#0B6E99" size="large" style={{ marginTop: 28 }} /> : admins.map((admin) => (
        <View key={admin._id} style={styles.adminCard}>
          <View style={styles.adminHeader}>
            <Text style={styles.adminName}>{[admin.firstName, admin.lastName].filter(Boolean).join(" ") || "School administrator"}</Text>
            <Text style={[styles.status, admin.isActive ? styles.active : styles.inactive]}>{admin.isActive ? "Active" : "Disabled"}</Text>
          </View>
          <Text style={styles.email}>{admin.email}</Text>
          <Text style={styles.meta}>{admin.lastLogin ? `Last login: ${new Date(admin.lastLogin).toLocaleString()}` : "No recorded login"}</Text>
          <Pressable disabled={busyId === admin._id || !admin.isActive} onPress={() => void resetPassword(admin)} style={[styles.resetButton, (busyId === admin._id || !admin.isActive) && styles.disabled]}>
            {busyId === admin._id ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.resetText}>Reset password</Text>}
          </Pressable>
        </View>
      ))}
      {!loading && !admins.length && <View style={styles.empty}><Text style={styles.adminName}>No school administrator accounts found.</Text></View>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 18, paddingTop: 52, paddingBottom: 45 },
  back: { color: "#0B6E99", fontSize: 12, fontWeight: "900", marginBottom: 15 },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 26, fontWeight: "900", marginTop: 18 },
  subtitle: { color: "#64748B", fontSize: 12, marginTop: 6 },
  adminCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 11 },
  adminHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  adminName: { color: "#1E293B", fontSize: 14, fontWeight: "900", flex: 1 },
  status: { fontSize: 9, fontWeight: "900", paddingHorizontal: 8, paddingVertical: 5, borderRadius: 15, overflow: "hidden" },
  active: { color: "#166534", backgroundColor: "#DCFCE7" },
  inactive: { color: "#991B1B", backgroundColor: "#FEE2E2" },
  email: { color: "#475569", fontSize: 11, marginTop: 7 },
  meta: { color: "#94A3B8", fontSize: 10, marginTop: 5 },
  resetButton: { backgroundColor: "#0B6E99", borderRadius: 9, padding: 12, alignItems: "center", marginTop: 12 },
  resetText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  issued: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 13, padding: 15, marginTop: 16 },
  issuedTitle: { color: "#92400E", fontSize: 12, fontWeight: "900" },
  issuedName: { color: "#1E293B", fontSize: 14, fontWeight: "900", marginTop: 10 },
  issuedEmail: { color: "#64748B", fontSize: 11, marginTop: 4 },
  password: { color: "#0B6E99", backgroundColor: "#E6F4FA", borderRadius: 9, padding: 13, fontSize: 17, fontWeight: "900", marginTop: 12, letterSpacing: 1 },
  note: { color: "#92400E", fontSize: 10, lineHeight: 16, marginTop: 10 },
  actions: { flexDirection: "row", gap: 8, marginTop: 13 },
  shareButton: { flex: 1, backgroundColor: "#0B6E99", borderRadius: 9, padding: 11, alignItems: "center" },
  shareText: { color: "#FFFFFF", fontSize: 10, fontWeight: "900" },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 16, marginTop: 14 },
});
