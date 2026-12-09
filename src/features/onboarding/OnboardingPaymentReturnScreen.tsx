import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

export function OnboardingPaymentReturnScreen() {
  const params = useLocalSearchParams<{ reference?: string; trxref?: string }>();
  const router = useRouter();
  const [status, setStatus] = useState<"checking" | "success" | "pending">("checking");
  const [message, setMessage] = useState("Verifying your school subscription payment with Paystack…");
  const [portalUrl, setPortalUrl] = useState("");

  const verify = useCallback(async () => {
    setStatus("checking");
    setMessage("Verifying your school subscription payment with Paystack…");
    try {
      const pending = await sessionStorage.getPendingOnboarding();
      const reference = String(params.reference ?? params.trxref ?? pending?.reference ?? "").trim();
      if (!reference) throw new Error("No payment reference was found. Return to school registration and check the payment status.");
      await apiRequest(`/onboarding/paystack/verify/${encodeURIComponent(reference)}`);
      await sessionStorage.clearPendingOnboarding();
      const schoolPortalUrl = pending?.slug ? `https://${pending.slug}.edutrack.cloud` : "";
      setPortalUrl(schoolPortalUrl);
      setStatus("success");
      setMessage("Your subscription payment has been verified. Your school portal is ready. Sign in with the school administrator email and password used during registration.");
    } catch (cause) {
      setStatus("pending");
      setMessage(cause instanceof Error ? cause.message : "Payment is not confirmed yet. You can verify again.");
    }
  }, [params.reference, params.trxref]);

  useEffect(() => { void verify(); }, [verify]);

  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.brand}>EduTrack</Text>
        <Text style={styles.title}>School registration payment</Text>
        {status === "checking" ? <ActivityIndicator color="#0B6E99" size="large" style={{ marginVertical: 24 }} /> : (
          <View style={[styles.icon, status === "success" ? styles.successIcon : styles.pendingIcon]}>
            <Text style={styles.iconText}>{status === "success" ? "✓" : "!"}</Text>
          </View>
        )}
        <Text style={styles.message}>{message}</Text>
        {!!portalUrl && status === "success" && (
          <Pressable onPress={() => void Linking.openURL(portalUrl).catch(() => setMessage("Payment is verified, but the portal could not be opened. Please check your connection and try the portal link again."))}>
            <Text style={styles.portal}>{portalUrl}</Text>
          </Pressable>
        )}
        {status === "pending" && <Pressable onPress={() => void verify()} style={styles.secondary}><Text style={styles.secondaryText}>Verify payment again</Text></Pressable>}
        {status === "success" && !!portalUrl && (
          <Pressable onPress={() => void Linking.openURL(portalUrl).catch(() => setMessage("Payment is verified, but the portal could not be opened. Please try again."))} style={styles.primary}>
            <Text style={styles.primaryText}>Open School Portal</Text>
          </Pressable>
        )}
        <Pressable onPress={() => router.replace("/(auth)/sign-in")} style={status === "success" ? styles.secondary : styles.primary}>
          <Text style={status === "success" ? styles.secondaryText : styles.primaryText}>Continue to EduTrack App</Text>
        </Pressable>
        <Text style={styles.note}>EduTrack activates paid subscriptions only after the payment provider confirms the transaction.</Text>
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
  successIcon: { backgroundColor: "#DCFCE7" },
  pendingIcon: { backgroundColor: "#FEF3C7" },
  iconText: { color: "#166534", fontSize: 28, fontWeight: "900" },
  portal: { color: "#075985", fontSize: 12, fontWeight: "900", textAlign: "center", marginTop: 10 },
  message: { color: "#475569", fontSize: 13, lineHeight: 20, textAlign: "center" },
  primary: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 15, alignItems: "center", marginTop: 22 },
  primaryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  secondary: { borderWidth: 1, borderColor: "#0B6E99", borderRadius: 11, padding: 13, alignItems: "center", marginTop: 12 },
  secondaryText: { color: "#0B6E99", fontSize: 12, fontWeight: "900" },
  note: { color: "#94A3B8", fontSize: 10, lineHeight: 16, textAlign: "center", marginTop: 18 },
});
