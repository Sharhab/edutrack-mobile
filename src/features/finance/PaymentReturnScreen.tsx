import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

export function PaymentReturnScreen() {
  const params = useLocalSearchParams<{ reference?: string; trxref?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [status, setStatus] = useState<"checking" | "success" | "pending" | "error">("checking");
  const [message, setMessage] = useState("Checking the Paystack transaction with EduTrack…");

  const verify = useCallback(async () => {
    setStatus("checking");
    setMessage("Checking the Paystack transaction with EduTrack…");
    try {
      if (user?.role !== "parent") throw new Error("Sign in with the parent account that started this payment.");
      const pending = await sessionStorage.getPendingPayment();
      const reference = String(params.reference ?? params.trxref ?? pending?.reference ?? "").trim();
      if (!reference) throw new Error("No payment reference was found. Return to Invoices and payments to check pending transactions.");
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again to verify your payment.");
      await apiRequest(`/parent-payments/verify/${encodeURIComponent(reference)}`, { token });
      await sessionStorage.clearPendingPayment();
      setStatus("success");
      setMessage("Payment verified successfully. Your school invoice has been updated.");
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : "Payment could not be verified yet.";
      setStatus("pending");
      setMessage(text);
    }
  }, [params.reference, params.trxref, user?.role]);

  useEffect(() => { void verify(); }, [verify]);

  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.brand}>EduTrack</Text>
        <Text style={styles.title}>Payment return</Text>
        {status === "checking" ? <ActivityIndicator color="#0B6E99" size="large" style={{ marginVertical: 22 }} /> : (
          <View style={[styles.icon, status === "success" ? styles.successIcon : styles.pendingIcon]}>
            <Text style={styles.iconText}>{status === "success" ? "✓" : "!"}</Text>
          </View>
        )}
        <Text style={styles.message}>{message}</Text>
        {status === "pending" && <Pressable onPress={() => void verify()} style={styles.secondary}><Text style={styles.secondaryText}>Verify again</Text></Pressable>}
        <Pressable onPress={() => router.replace("/(parent)/payments")} style={styles.primary}>
          <Text style={styles.primaryText}>Return to invoices</Text>
        </Pressable>
        <Text style={styles.note}>EduTrack updates the invoice only after the payment provider confirms the transaction.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB", justifyContent: "center", padding: 20 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 18, padding: 22 },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 25, fontWeight: "900", marginTop: 20 },
  icon: { width: 54, height: 54, borderRadius: 27, alignItems: "center", justifyContent: "center", alignSelf: "center", marginVertical: 22 },
  successIcon: { backgroundColor: "#DCFCE7" },
  pendingIcon: { backgroundColor: "#FEF3C7" },
  iconText: { color: "#166534", fontSize: 28, fontWeight: "900" },
  message: { color: "#475569", fontSize: 13, lineHeight: 20, textAlign: "center" },
  primary: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 15, alignItems: "center", marginTop: 22 },
  primaryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  secondary: { borderWidth: 1, borderColor: "#0B6E99", borderRadius: 11, padding: 13, alignItems: "center", marginTop: 12 },
  secondaryText: { color: "#0B6E99", fontSize: 12, fontWeight: "900" },
  note: { color: "#94A3B8", fontSize: 10, lineHeight: 16, textAlign: "center", marginTop: 18 },
});
