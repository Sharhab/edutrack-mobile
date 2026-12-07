import { useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, Linking } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { apiPublicUpload } from "@/api/client";
import { sessionStorage } from "@/services/session";

type OnboardingResult = { publicUrl?: string; loginUrl?: string; school?: { name?: string; slug?: string } };
type PaymentInit = { authorizationUrl: string; reference: string; schoolId: string; amount: number };

const PLAN_PRICING = {
  monthly: { starter: 10000, growth: 25000, premium: 50000 },
  quarterly: { starter: 27000, growth: 67500, premium: 135000 },
  yearly: { starter: 96000, growth: 240000, premium: 480000 },
} as const;
const MAX_LOGO_SIZE = 2 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const formatNaira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

export function SchoolOnboardingScreen() {
  const router = useRouter();
  const [schoolName, setSchoolName] = useState("");
  const [slug, setSlug] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [principalName, setPrincipalName] = useState("");
  const [themeColor, setThemeColor] = useState("#0B6E99");
  const [plan, setPlan] = useState<"starter" | "growth" | "premium">("starter");
  const [billingCycle, setBillingCycle] = useState<"monthly" | "quarterly" | "yearly">("monthly");
  const [logo, setLogo] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [logoError, setLogoError] = useState("");
  const [busy, setBusy] = useState<"trial" | "payment" | "">("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<OnboardingResult | null>(null);

  function formData(includeCallback: boolean) {
    const data = new FormData();
    const fields: Record<string, string> = {
      schoolName: schoolName.trim(),
      slug: slug.trim().toLowerCase(),
      adminFirstName: firstName.trim(),
      adminLastName: lastName.trim(),
      adminEmail: email.trim().toLowerCase(),
      adminPassword: password,
      confirmPassword,
      phone: phone.trim(),
      address: address.trim(),
      principalName: principalName.trim(),
      themeColor,
      plan,
      billingCycle,
    };
    if (includeCallback) fields.callbackUrl = process.env.EXPO_PUBLIC_ONBOARDING_CALLBACK_URL || "edutrack://onboarding-payment-return";
    Object.entries(fields).forEach(([key, value]) => data.append(key, value));
    if (logo) {
      const extension = logo.uri.split(".").pop()?.split("?")[0] || "jpg";
      const mimeType = logo.mimeType ?? (extension.toLowerCase() === "png" ? "image/png" : "image/jpeg");
      data.append("logo", {
        uri: logo.uri,
        name: logo.fileName ?? `school-logo.${extension}`,
        type: mimeType,
      } as unknown as Blob);
    }
    return data;
  }

  function validate() {
    if (schoolName.trim().length < 2) return "Enter the school name.";
    if (slug.trim().length < 3 || slug.trim().length > 50 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.trim().toLowerCase())) return "Use 3–50 lowercase letters or numbers, with single hyphens between words.";
    if (firstName.trim().length < 2 || lastName.trim().length < 2) return "Enter the administrator's first and last name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return "Enter a valid administrator email address.";
    if (password.length < 6) return "The administrator password must contain at least 6 characters.";
    if (password !== confirmPassword) return "The administrator passwords do not match.";
    if (!/^#[0-9a-fA-F]{6}$/.test(themeColor.trim())) return "Enter a valid 6-digit brand color, for example #0B6E99.";
    if (logoError) return logoError;
    return "";
  }

  async function startTrial() {
    setError(""); setSuccess(null);
    const validation = validate();
    if (validation) { setError(validation); return; }
    setBusy("trial");
    try {
      const result = await apiPublicUpload<OnboardingResult>("/onboarding/trial", formData(false));
      setSuccess(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to register the school.");
    } finally { setBusy(""); }
  }

  async function startPayment() {
    setError(""); setSuccess(null);
    const validation = validate();
    if (validation) { setError(validation); return; }
    setBusy("payment");
    try {
      const result = await apiPublicUpload<PaymentInit>("/onboarding/paystack/initialize", formData(true));
      if (!result.authorizationUrl || !result.reference) throw new Error("Payment checkout could not be initialized.");
      await sessionStorage.savePendingOnboarding(result.reference, slug.trim().toLowerCase());
      await Linking.openURL(result.authorizationUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to initialize school subscription payment.");
    } finally { setBusy(""); }
  }

  async function chooseLogo() {
    setError("");
    setLogoError("");
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { setError("Allow photo-library access to choose the school logo."); return; }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"], allowsEditing: true, quality: 0.7,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const mimeType = asset.mimeType?.toLowerCase() ?? "";
      if (!ALLOWED_LOGO_TYPES.has(mimeType)) {
        setLogo(null);
        setLogoError("Choose a PNG, JPG, or WebP image.");
        return;
      }
      if (asset.fileSize != null && asset.fileSize > MAX_LOGO_SIZE) {
        setLogo(null);
        setLogoError("School logo must be 2 MB or smaller.");
        return;
      }
      setLogo(asset);
    } catch {
      setError("Unable to open the photo library. Please try again.");
    }
  }

  function removeLogo() {
    setLogo(null);
    setLogoError("");
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Register your school</Text>
      <Text style={styles.subtitle}>Create a school portal and administrator account. You can start with a 7-day trial or activate a paid plan.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {success ? (
        <View style={styles.successCard}>
          <Text style={styles.successTitle}>School registration successful</Text>
          <Text style={styles.successText}>{success.school?.name ?? schoolName} is ready.</Text>
          <Text style={styles.label}>School portal</Text>
          <Text style={styles.url}>{success.publicUrl}</Text>
          <Text style={styles.label}>Administrator login</Text>
          <Text style={styles.url}>{success.loginUrl}</Text>
          <Pressable onPress={() => router.replace("/(auth)/sign-in")} style={styles.primary}><Text style={styles.primaryText}>Continue to sign in</Text></Pressable>
        </View>
      ) : (
        <>
          <View style={styles.panel}>
            <Text style={styles.section}>School details</Text>
            <Text style={styles.label}>School name</Text>
            <TextInput value={schoolName} onChangeText={setSchoolName} style={styles.input} placeholder="School name" />
            <Text style={styles.label}>School portal slug</Text>
            <TextInput value={slug} onChangeText={(value) => setSlug(value.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-"))} autoCapitalize="none" autoCorrect={false} style={styles.input} placeholder="my-school" />
            <Text style={styles.helper}>{slug ? `https://${slug}.edutrack.cloud` : "Your school portal address"}</Text>
            <Text style={styles.label}>Phone</Text>
            <TextInput value={phone} onChangeText={setPhone} style={styles.input} keyboardType="phone-pad" placeholder="School phone number" />
            <Text style={styles.label}>Address</Text>
            <TextInput value={address} onChangeText={setAddress} style={styles.input} placeholder="School address" />
            <Text style={styles.label}>Principal name</Text>
            <TextInput value={principalName} onChangeText={setPrincipalName} style={styles.input} placeholder="Principal / head teacher" />
            <Text style={styles.label}>School logo</Text>
            {logo && <Image source={{ uri: logo.uri }} style={styles.logo} resizeMode="contain" />}
            <Pressable onPress={() => void chooseLogo()} style={styles.secondary}><Text style={styles.secondaryText}>{logo ? "Change school logo" : "Choose school logo"}</Text></Pressable>
            {logo && <Pressable onPress={removeLogo} style={styles.removeLogo}><Text style={styles.removeLogoText}>Remove logo</Text></Pressable>}
            {!!logoError && <Text style={styles.error}>{logoError}</Text>}
            <Text style={styles.note}>PNG, JPG or WebP · maximum 2 MB · optional</Text>
            <Text style={styles.label}>Brand color (hex)</Text>
            <TextInput value={themeColor} onChangeText={setThemeColor} style={styles.input} autoCapitalize="none" placeholder="#0B6E99" />
          </View>

          <View style={styles.panel}>
            <Text style={styles.section}>Administrator account</Text>
            <Text style={styles.label}>First name</Text>
            <TextInput value={firstName} onChangeText={setFirstName} style={styles.input} placeholder="First name" />
            <Text style={styles.label}>Last name</Text>
            <TextInput value={lastName} onChangeText={setLastName} style={styles.input} placeholder="Last name" />
            <Text style={styles.label}>Email address</Text>
            <TextInput value={email} onChangeText={setEmail} style={styles.input} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="admin@example.com" />
            <Text style={styles.label}>Password</Text>
            <TextInput value={password} onChangeText={setPassword} style={styles.input} secureTextEntry autoCapitalize="none" placeholder="At least 6 characters" />
            <Text style={styles.label}>Confirm password</Text>
            <TextInput value={confirmPassword} onChangeText={setConfirmPassword} style={styles.input} secureTextEntry autoCapitalize="none" placeholder="Repeat password" />
          </View>

          <View style={styles.panel}>
            <Text style={styles.section}>Subscription plan</Text>
            <View style={styles.choices}>{(["starter", "growth", "premium"] as const).map((item) => <Pressable key={item} onPress={() => setPlan(item)}><Text style={[styles.choice, plan === item && styles.choiceActive]}>{item.toUpperCase()}</Text></Pressable>)}</View>
            <Text style={styles.label}>Billing cycle</Text>
            <View style={styles.choices}>{(["monthly", "quarterly", "yearly"] as const).map((item) => <Pressable key={item} onPress={() => setBillingCycle(item)}><Text style={[styles.choice, billingCycle === item && styles.choiceActive]}>{item}</Text></Pressable>)}</View>
            <View style={styles.priceCard}>
              <Text style={styles.priceLabel}>TOTAL DUE FOR {billingCycle.toUpperCase()}</Text>
              <Text style={styles.price}>{formatNaira(PLAN_PRICING[billingCycle][plan])}</Text>
              <Text style={styles.priceNote}>Price shown before checkout. Paystack will confirm the final amount before payment.</Text>
            </View>
            <Pressable disabled={Boolean(busy)} onPress={() => void startTrial()} style={[styles.trial, busy && styles.disabled]}>
              {busy === "trial" ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Start 7-day free trial</Text>}
            </Pressable>
            <Pressable disabled={Boolean(busy)} onPress={() => void startPayment()} style={[styles.primary, busy && styles.disabled]}>
              {busy === "payment" ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Continue to secure payment</Text>}
            </Pressable>
            <Text style={styles.note}>Payment activation is confirmed by the EduTrack API and Paystack. Do not close the app until the payment return is verified.</Text>
          </View>
          <Pressable onPress={() => router.replace("/(auth)/sign-in")} style={styles.back}><Text style={styles.backText}>Already have an account? Sign in</Text></Pressable>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 55, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 7 },
  panel: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 14, padding: 15, marginTop: 16 },
  section: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  label: { color: "#334155", fontSize: 11, fontWeight: "800", marginTop: 13, marginBottom: 6 },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 12, color: "#1E293B", fontSize: 12 },
  helper: { color: "#0B6E99", fontSize: 10, marginTop: 5 },
  logo: { width: 110, height: 75, marginTop: 8 },
  secondary: { borderWidth: 1, borderColor: "#0B6E99", borderRadius: 9, padding: 11, alignItems: "center", marginTop: 8 },
  secondaryText: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  removeLogo: { alignSelf: "flex-start", paddingVertical: 8 },
  removeLogoText: { color: "#B91C1C", fontSize: 10, fontWeight: "800" },
  priceCard: { backgroundColor: "#EFF8FC", borderRadius: 10, padding: 13, marginTop: 16 },
  priceLabel: { color: "#64748B", fontSize: 9, fontWeight: "900", letterSpacing: 0.7 },
  price: { color: "#075985", fontSize: 25, fontWeight: "900", marginTop: 5 },
  priceNote: { color: "#64748B", fontSize: 10, lineHeight: 15, marginTop: 5 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9, fontSize: 10, fontWeight: "900" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  trial: { backgroundColor: "#166534", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 20 },
  primary: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 10 },
  primaryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  disabled: { opacity: 0.55 },
  note: { color: "#94A3B8", fontSize: 10, lineHeight: 16, marginTop: 12 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  successCard: { backgroundColor: "#DCFCE7", borderRadius: 14, padding: 18, marginTop: 20 },
  successTitle: { color: "#166534", fontSize: 16, fontWeight: "900" },
  successText: { color: "#166534", fontSize: 12, marginTop: 8 },
  url: { color: "#075985", fontSize: 11, fontWeight: "900", marginTop: 5 },
  back: { alignItems: "center", padding: 14 },
  backText: { color: "#0B6E99", fontSize: 11, fontWeight: "800" },
});
