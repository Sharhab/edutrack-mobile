import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type Account = { _id: string; firstName?: string; lastName?: string; admissionNumber?: string; employeeId?: string; status?: string; isActive?: boolean; userId?: { firstName?: string; lastName?: string; email?: string; isActive?: boolean } };

export function CredentialResetScreen() {
  const [kind, setKind] = useState<"student" | "teacher" | "parent">("student");
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const endpoint = kind === "student" ? "/students" : kind === "teacher" ? "/teachers" : "/parents";
      const rows = await apiRequest<Account[]>(endpoint, { token });
      const activeRows = rows.filter((item) => kind === "parent" ? item.userId?.isActive !== false : item.status === "active");
      setAccounts(activeRows);
      setSelectedId(activeRows[0]?._id ?? "");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load accounts."); }
    finally { setLoading(false); }
  }, [kind]);

  useEffect(() => { void load(); }, [load]);

  async function reset() {
    if (!selectedId) { setError("Select an active account."); return; }
    if (temporaryPassword.length < 12 || temporaryPassword.length > 128) {
      setError("Temporary password must contain between 12 and 128 characters.");
      return;
    }
    setSaving(true); setError(""); setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(`/${kind === "student" ? "students" : kind === "teacher" ? "teachers" : "parents"}/${encodeURIComponent(selectedId)}/reset-password`, {
        method: "POST", token, body: { temporaryPassword },
      });
      setTemporaryPassword("");
      setMessage(`Temporary password reset successfully. Share the new password securely with the ${kind} and ask them to change it after signing in.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to reset password."); }
    finally { setSaving(false); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Reset login password</Text>
      <Text style={styles.subtitle}>Set a new temporary password for an active student, teacher or parent account.</Text>
      <View style={styles.choices}>{(["student", "teacher", "parent"] as const).map((value) => <Pressable key={value} onPress={() => { setKind(value); setSelectedId(""); setMessage(""); setError(""); }}><Text style={[styles.choice, kind === value && styles.choiceActive]}>{value}</Text></Pressable>)}</View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 25 }} /> : (
        <>
          <Text style={styles.label}>Select {kind}</Text>
          {accounts.map((account) => {
            const name = [account.firstName ?? account.userId?.firstName, account.lastName ?? account.userId?.lastName].filter(Boolean).join(" ");
            const selected = selectedId === account._id;
            return <Pressable key={account._id} onPress={() => setSelectedId(account._id)} style={[styles.account, selected && styles.accountSelected]}>
              <Text style={styles.accountName}>{name || kind}</Text>
              <Text style={styles.meta}>{kind === "student" ? account.admissionNumber : kind === "teacher" ? account.employeeId : account.userId?.email}</Text>
            </Pressable>;
          })}
          {!accounts.length && <Text style={styles.meta}>No active {kind} accounts found.</Text>}
          <Text style={styles.label}>New temporary password (12–128 characters)</Text>
          <TextInput value={temporaryPassword} onChangeText={setTemporaryPassword} style={styles.input} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="Enter a strong temporary password" />
          <Pressable disabled={saving || !accounts.length} onPress={() => void reset()} style={[styles.submit, (saving || !accounts.length) && styles.disabled]}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Reset password</Text>}
          </Pressable>
          <Text style={styles.helper}>Resetting a password immediately invalidates existing sessions for that account. Do not reuse passwords or send them in public groups.</Text>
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
  choices: { flexDirection: "row", gap: 8, marginTop: 20 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 14, paddingVertical: 10, fontSize: 11, fontWeight: "800", textTransform: "capitalize" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 18, marginBottom: 7 },
  account: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 10, padding: 12, marginTop: 7 },
  accountSelected: { backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  accountName: { color: "#1E293B", fontSize: 12, fontWeight: "900" },
  meta: { color: "#64748B", fontSize: 10, marginTop: 4 },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 13, color: "#1E293B", fontSize: 13 },
  submit: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 20 },
  submitText: { color: "#FFFFFF", fontWeight: "900" },
  disabled: { opacity: 0.55 },
  helper: { color: "#829AB1", fontSize: 11, lineHeight: 17, marginTop: 14 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
