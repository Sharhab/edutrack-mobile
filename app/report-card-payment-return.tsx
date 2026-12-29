import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

export default function ReportCardPaymentReturnScreen() {
  const params = useLocalSearchParams<{ reference?: string; trxref?: string }>();
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [message, setMessage] = useState("Verifying your report-card payment with Paystack…");
  const [verified, setVerified] = useState(false);

  const verify = useCallback(async () => {
    setChecking(true);
    setVerified(false);
    setMessage("Verifying your report-card payment with Paystack…");
    try {
      const reference = String(params.reference ?? params.trxref ?? "").trim();
      if (!reference) throw new Error("No payment reference was returned. Open Billing and check the invoice status.");
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again before checking this payment.");
      await apiRequest(`/billing/report-cards/paystack/verify/${encodeURIComponent(reference)}`, { token });
      setVerified(true);
      setMessage("Paystack has confirmed the payment. Your selected term's full report-card bundle should now be unlocked.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Payment is not confirmed yet. You can check again.");
    } finally {
      setChecking(false);
    }
  }, [params.reference, params.trxref]);

  useEffect(() => { void verify(); }, [verify]);

  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.brand}>EduTrack</Text>
        <Text style={styles.title}>Report-card payment</Text>
        {checking ? <ActivityIndicator size="large" color="#0B6E99" style={{ marginVertical: 24 }} /> : (
          <View style={[styles.icon, verified ? styles.success : styles.pending]}>
            <Text style={styles.iconText}>{verified ? "✓" : "!"}</Text>
          </View>
        )}
        <Text style={styles.message}>{message}</Text>
        {!checking && !verified && <Pressable onPress={() => void verify()} style={styles.secondary}><Text style={styles.secondaryText}>Verify payment again</Text></Pressable>}
        <Pressable onPress={() => router.replace("/(admin)/billing")} style={styles.primary}><Text style={styles.primaryText}>Return to Billing</Text></Pressable>
        <Text style={styles.note}>EduTrack unlocks report-card generation only after the backend verifies the Paystack transaction.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB", justifyContent: "center", padding: 20 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 18, padding: 22 },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 23, fontWeight: "900", marginTop: 20 },
  icon: { width: 54, height: 54, borderRadius: 27, alignItems: "center", justifyContent: "center", alignSelf: "center", marginVertical: 22 },
  success: { backgroundColor: "#DCFCE7" },
  pending: { backgroundColor: "#FEF3C7" },
  iconText: { color: "#166534", fontSize: 28, fontWeight: "900" },
  message: { color: "#475569", fontSize: 13, lineHeight: 20, textAlign: "center" },
  primary: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 15, alignItems: "center", marginTop: 22 },
  primaryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  secondary: { borderWidth: 1, borderColor: "#0B6E99", borderRadius: 11, padding: 13, alignItems: "center", marginTop: 12 },
  secondaryText: { color: "#0B6E99", fontSize: 12, fontWeight: "900" },
  note: { color: "#94A3B8", fontSize: 10, lineHeight: 16, textAlign: "center", marginTop: 18 },
});
