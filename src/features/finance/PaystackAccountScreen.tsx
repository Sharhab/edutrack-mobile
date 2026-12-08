import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type Bank = { name: string; code: string; slug?: string };
type AccountStatus = {
  connected?: boolean;
  isVerified?: boolean;
  verificationCheckedAt?: string | null;
  subaccountCode?: string;
};
type ResolvedAccount = { accountName: string; accountNumberLast4: string };

export function PaystackAccountScreen() {
  const [banks, setBanks] = useState<Bank[]>([]);
  const [selectedBank, setSelectedBank] = useState<Bank | null>(null);
  const [accountNumber, setAccountNumber] = useState("");
  const [resolved, setResolved] = useState<ResolvedAccount | null>(null);
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingBanks, setLoadingBanks] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const token = useCallback(async () => {
    const value = await sessionStorage.getToken();
    if (!value) throw new Error("Please sign in again.");
    return value;
  }, []);

  const loadStatus = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError("");
    try {
      const auth = await token();
      const result = await apiRequest<AccountStatus>("/finance/paystack/subaccount-status", { token: auth });
      setStatus(result);
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : "Unable to load Paystack status.";
      if (text.toLowerCase().includes("not connected")) setStatus({ connected: false });
      else setError(text);
    } finally {
      setLoading(false);
    }
  }, [token]);

  const loadBanks = useCallback(async () => {
    setLoadingBanks(true);
    setError("");
    try {
      const auth = await token();
      const result = await apiRequest<Bank[]>("/finance/paystack/banks", { token: auth });
      setBanks(Array.isArray(result) ? result : []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load banks.");
    } finally {
      setLoadingBanks(false);
    }
  }, [token]);

  useEffect(() => { void loadStatus(); }, [loadStatus]);

  async function resolveAccount() {
    if (!selectedBank) { setError("Select your settlement bank."); return; }
    if (!/^\d{10}$/.test(accountNumber)) { setError("Enter a valid 10-digit account number."); return; }
    setError(""); setMessage(""); setResolved(null); setResolving(true);
    try {
      const auth = await token();
      const result = await apiRequest<ResolvedAccount>("/finance/paystack/resolve-account", {
        method: "POST", token: auth, body: { bankCode: selectedBank.code, accountNumber },
      });
      setResolved(result);
      setMessage("Account name successfully resolved. Confirm the details before connecting.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not verify this bank account.");
    } finally { setResolving(false); }
  }

  async function connectAccount() {
    if (!selectedBank || !resolved || !/^\d{10}$/.test(accountNumber)) return;
    setError(""); setMessage(""); setConnecting(true);
    try {
      const auth = await token();
      const result = await apiRequest<AccountStatus & { accountName?: string; settlementBank?: string; accountNumberLast4?: string }>(
        "/finance/paystack/connect",
        { method: "POST", token: auth, body: { bankCode: selectedBank.code, accountNumber } },
      );
      setStatus({ connected: result.connected, isVerified: result.isVerified, verificationCheckedAt: result.verificationCheckedAt });
      setAccountNumber("");
      setResolved(null);
      setSelectedBank(null);
      setMessage("Your school's Paystack account is connected. Verification may still be pending with Paystack.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to connect Paystack account.");
    } finally { setConnecting(false); }
  }

  async function refreshStatus() {
    setRefreshing(true); setError(""); setMessage("");
    await loadStatus(true);
    setRefreshing(false);
  }

  const connected = status?.connected === true;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack · Payments</Text>
      <Text style={styles.title}>Paystack settlement account</Text>
      <Text style={styles.subtitle}>Connect the school&apos;s Nigerian bank account so eligible online school-fee payments can settle through its Paystack subaccount.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : (
        <>
          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>Connection status</Text>
            <View style={styles.statusRow}>
              <View style={[styles.dot, { backgroundColor: connected ? "#16A34A" : "#D97706" }]} />
              <Text style={styles.statusText}>{connected ? "Connected to Paystack" : "Not connected"}</Text>
            </View>
            {connected && (
              <>
                <Text style={styles.meta}>Verification: {status?.isVerified === true ? "Verified" : status?.isVerified === false ? "Pending / not verified" : "Not yet confirmed"}</Text>
                {!!status?.verificationCheckedAt && <Text style={styles.meta}>Last checked: {new Date(status.verificationCheckedAt).toLocaleString()}</Text>}
                <Text style={styles.helper}>Paystack verification is controlled by Paystack. A connected account may remain pending until Paystack completes its checks.</Text>
                <Pressable disabled={refreshing} onPress={() => void refreshStatus()} style={styles.secondaryButton}>
                  <Text style={styles.secondaryText}>{refreshing ? "Refreshing…" : "Refresh verification status"}</Text>
                </Pressable>
              </>
            )}
          </View>

          {!connected && (
            <View style={styles.panel}>
              <Text style={styles.sectionTitle}>Connect a bank account</Text>
              <Text style={styles.helper}>Use the bank account that should receive settlements. Your full account number is sent securely to EduTrack&apos;s backend for verification and is not saved in the mobile app.</Text>
              <Pressable disabled={loadingBanks} onPress={() => void loadBanks()} style={styles.secondaryButton}>
                <Text style={styles.secondaryText}>{loadingBanks ? "Loading banks…" : banks.length ? "Reload bank list" : "Load Nigerian banks"}</Text>
              </Pressable>
              {banks.map((bank) => (
                <Pressable key={bank.code} onPress={() => { setSelectedBank(bank); setResolved(null); setMessage(""); }} style={[styles.bank, selectedBank?.code === bank.code && styles.bankSelected]}>
                  <Text style={[styles.bankName, selectedBank?.code === bank.code && styles.bankNameSelected]}>{bank.name}</Text>
                  {selectedBank?.code === bank.code && <Text style={styles.selectedMark}>Selected</Text>}
                </Pressable>
              ))}
              {!!selectedBank && <Text style={styles.selectedBank}>Selected bank: {selectedBank.name}</Text>}
              <Text style={styles.label}>10-digit account number</Text>
              <TextInput
                value={accountNumber}
                onChangeText={(value) => { setAccountNumber(value.replace(/\D/g, "").slice(0, 10)); setResolved(null); }}
                keyboardType="number-pad"
                maxLength={10}
                placeholder="Enter account number"
                style={styles.input}
                secureTextEntry
              />
              <Pressable disabled={resolving || connecting} onPress={() => void resolveAccount()} style={[styles.primaryButton, (resolving || connecting) && styles.disabled]}>
                {resolving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Verify account name</Text>}
              </Pressable>
              {!!resolved && (
                <View style={styles.confirm}>
                  <Text style={styles.confirmLabel}>Resolved account name</Text>
                  <Text style={styles.accountName}>{resolved.accountName}</Text>
                  <Text style={styles.meta}>{selectedBank?.name} · Account ending {resolved.accountNumberLast4}</Text>
                  <Pressable disabled={connecting} onPress={() => void connectAccount()} style={[styles.primaryButton, connecting && styles.disabled]}>
                    {connecting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Confirm and connect Paystack</Text>}
                  </Pressable>
                </View>
              )}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 18, paddingTop: 22, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 14, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 25, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  panel: { backgroundColor: "#FFFFFF", borderRadius: 15, borderWidth: 1, borderColor: "#E2EAF0", padding: 16, marginTop: 18 },
  sectionTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900" },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 9, marginTop: 14 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  statusText: { color: "#1E293B", fontWeight: "900", fontSize: 13 },
  meta: { color: "#64748B", fontSize: 11, marginTop: 8 },
  helper: { color: "#829AB1", fontSize: 11, lineHeight: 17, marginTop: 10 },
  secondaryButton: { backgroundColor: "#E4F4FA", borderRadius: 9, padding: 12, alignItems: "center", marginTop: 14 },
  secondaryText: { color: "#075985", fontSize: 11, fontWeight: "900" },
  bank: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 12, borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 9, marginTop: 8 },
  bankSelected: { borderColor: "#0B6E99", backgroundColor: "#EFF8FC" },
  bankName: { color: "#334155", fontSize: 12, fontWeight: "700", flex: 1 },
  bankNameSelected: { color: "#075985", fontWeight: "900" },
  selectedMark: { color: "#0B6E99", fontSize: 10, fontWeight: "900" },
  selectedBank: { color: "#075985", fontSize: 11, fontWeight: "800", marginTop: 12 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 16, marginBottom: 7 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 12, color: "#1E293B", fontSize: 13 },
  primaryButton: { backgroundColor: "#0B6E99", borderRadius: 9, padding: 13, alignItems: "center", marginTop: 13 },
  primaryText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  confirm: { backgroundColor: "#F0FDF4", borderWidth: 1, borderColor: "#BBF7D0", borderRadius: 11, padding: 13, marginTop: 16 },
  confirmLabel: { color: "#166534", fontSize: 10, fontWeight: "800" },
  accountName: { color: "#14532D", fontSize: 16, fontWeight: "900", marginTop: 5 },
  disabled: { opacity: 0.55 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
