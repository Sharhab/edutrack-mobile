import { useState } from "react";
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { apiPublicUpload } from "@/api/client";
import { sessionStorage } from "@/services/session";
import { ENROLMENT_PRICE_TIERS, getEnrolmentPrice, type EduTrackBillingCycle } from "./enrolmentPricing";

type OnboardingResult = { publicUrl?: string; loginUrl?: string; school?: { name?: string; slug?: string } };
type PaymentInit = { authorizationUrl: string; reference: string; schoolId: string; amount: number };
type BillingCycle = EduTrackBillingCycle;

const BILLING_CYCLES: { label: string; value: BillingCycle; hint: string }[] = [
  { label: "Monthly", value: "monthly", hint: "Pay every month" },
  { label: "Per term", value: "termly", hint: "Pay each academic term" },
  { label: "Annually", value: "annually", hint: "Save 10% with upfront annual payment" },
];
const MAX_LOGO_SIZE = 2 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const formatNaira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

export function SchoolOnboardingScreen() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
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
  const [themeColor, setThemeColor] = useState("#06b6d4");
  const [plan] = useState("starter");
  const [studentCount, setStudentCount] = useState("");
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("monthly");
  const [isTrial, setIsTrial] = useState(true);
  const [logo, setLogo] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [logoError, setLogoError] = useState("");
  const [busy, setBusy] = useState(false);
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
      themeColor: themeColor.trim(),
      plan,
      studentCount,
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

  function validateStepOne() {
    if (schoolName.trim().length < 2) return "Enter the school name.";
    if (slug.trim().length < 3 || slug.trim().length > 50 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.trim().toLowerCase())) return "Use 3–50 lowercase letters or numbers, with single hyphens between words.";
    if (firstName.trim().length < 2 || lastName.trim().length < 2) return "Enter the administrator's first and last name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return "Enter a valid administrator email address.";
    if (logoError) return logoError;
    return "";
  }

  function validateStepThree() {
    if (password.length < 6) return "The administrator password must contain at least 6 characters.";
    if (password !== confirmPassword) return "The administrator passwords do not match.";
    if (!/^#[0-9a-fA-F]{6}$/.test(themeColor.trim())) return "Enter a valid 6-digit brand color, for example #06b6d4.";
    return "";
  }

  function continueStep() {
    setError("");
    const validation =
      step === 1
        ? validateStepOne()
        : step === 2 && (!Number.isSafeInteger(Number(studentCount)) || Number(studentCount) < 1)
          ? "Enter a valid student count."
          : step === 2 && price === null
            ? "Schools above 2,000 students require a custom quote. Please contact EduTrack."
            : step === 3
              ? validateStepThree()
              : "";
    if (validation) { setError(validation); return; }
    if (step < 3) setStep((step + 1) as 2 | 3);
  }

  async function submitOnboarding() {
    setError("");
    const stepOneError = validateStepOne();
    if (stepOneError) {
      setError(stepOneError);
      setStep(1);
      return;
    }
    if (!Number.isSafeInteger(Number(studentCount)) || Number(studentCount) < 1) {
      setError("Enter a valid student count.");
      setStep(2);
      return;
    }
    if (price === null) {
      setError("Schools above 2,000 students require a custom quote. Please contact EduTrack.");
      setStep(2);
      return;
    }
    const stepThreeError = validateStepThree();
    if (stepThreeError) {
      setError(stepThreeError);
      setStep(3);
      return;
    }
    setBusy(true);
    try {
      if (isTrial) {
        const result = await apiPublicUpload<OnboardingResult>("/onboarding/trial", formData(false));
        setSuccess(result);
      } else {
        const result = await apiPublicUpload<PaymentInit>("/onboarding/paystack/initialize", formData(true));
        if (!result.authorizationUrl || !result.reference) throw new Error("Payment checkout could not be initialized.");
        await sessionStorage.savePendingOnboarding(result.reference, slug.trim().toLowerCase());
        await Linking.openURL(result.authorizationUrl);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to complete school registration.");
    } finally {
      setBusy(false);
    }
  }

  async function chooseLogo() {
    setError("");
    setLogoError("");
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { setError("Allow photo-library access to choose the school logo."); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, quality: 0.7 });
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

  async function openSchoolPortal(url: string) {
    try {
      await Linking.openURL(url);
    } catch {
      setError("Unable to open the school portal. Please check your internet connection or use the portal link shown below.");
    }
  }

  const numericStudentCount = Number(studentCount || 0);
  const price = getEnrolmentPrice(numericStudentCount, billingCycle);
  const selectedTier = ENROLMENT_PRICE_TIERS.find(
    (tier) => numericStudentCount >= tier.minStudents && numericStudentCount <= tier.maxStudents
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Register your school</Text>
      <Text style={styles.subtitle}>Create your school portal in three simple steps. Choose a 7-day free trial or a paid subscription.</Text>

      {!success && (
        <View style={styles.progressWrap}>
          <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${(step / 3) * 100}%` }]} /></View>
          <View style={styles.progressLabels}>
            {(["School details", "Choose plan", "Secure account"] as const).map((label, index) => (
              <Text key={label} style={[styles.progressLabel, step === index + 1 && styles.progressLabelActive]}>{index + 1}. {label}</Text>
            ))}
          </View>
        </View>
      )}

      {!!error && <Text style={styles.error}>{error}</Text>}

      {success ? (
        <View style={styles.successCard}>
          <Text style={styles.successTitle}>School registration successful</Text>
          <Text style={styles.successText}>{success.school?.name ?? schoolName} is ready.</Text>
          <Text style={styles.label}>School portal</Text>
          {!!success.publicUrl && <Pressable onPress={() => void openSchoolPortal(success.publicUrl!)}><Text style={styles.url}>{success.publicUrl}</Text></Pressable>}
          <Text style={styles.label}>Administrator login</Text>
          {!!success.loginUrl && <Pressable onPress={() => void openSchoolPortal(success.loginUrl!)}><Text style={styles.url}>{success.loginUrl}</Text></Pressable>}
          {success.publicUrl ? (
            <Pressable onPress={() => void openSchoolPortal(success.publicUrl!)} style={styles.primary}>
              <Text style={styles.primaryText}>Open School Portal</Text>
            </Pressable>
          ) : (
            <Text style={styles.note}>Your portal has been created. Use the sign-in option to continue in the EduTrack app.</Text>
          )}
          <Pressable onPress={() => router.replace("/(auth)/sign-in")} style={styles.secondary}>
            <Text style={styles.secondaryText}>Continue to EduTrack App</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {step === 1 && (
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
                <TextInput value={themeColor} onChangeText={setThemeColor} style={styles.input} autoCapitalize="none" placeholder="#06b6d4" />
              </View>
              <View style={styles.panel}>
                <Text style={styles.section}>Administrator details</Text>
                <Text style={styles.label}>First name</Text>
                <TextInput value={firstName} onChangeText={setFirstName} style={styles.input} placeholder="First name" />
                <Text style={styles.label}>Last name</Text>
                <TextInput value={lastName} onChangeText={setLastName} style={styles.input} placeholder="Last name" />
                <Text style={styles.label}>Email address</Text>
                <TextInput value={email} onChangeText={setEmail} style={styles.input} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="admin@example.com" />
              </View>
            </>
          )}

          {step === 2 && (
            <View style={styles.panel}>
              <Text style={styles.section}>School enrolment and subscription</Text>
              <Text style={styles.subtitle}>EduTrack pricing is based on the number of active students enrolled at your school.</Text>
              <Text style={styles.label}>Total student enrolment</Text>
              <TextInput
                value={studentCount}
                onChangeText={setStudentCount}
                style={styles.input}
                keyboardType="number-pad"
                placeholder="e.g. 150"
              />
              <Text style={styles.label}>Billing period</Text>
              <View style={styles.choices}>
                {BILLING_CYCLES.map((item) => (
                  <Pressable key={item.value} onPress={() => setBillingCycle(item.value)}>
                    <Text style={[styles.choice, billingCycle === item.value && styles.choiceActive]}>{item.label}</Text>
                    <Text style={styles.note}>{item.hint}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.priceCard}>
                <Text style={styles.priceLabel}>YOUR SCHOOL'S PRICE · {billingCycle.toUpperCase()}</Text>
                <Text style={styles.price}>{price === null ? "Custom quote" : formatNaira(price)}</Text>
                {!!selectedTier && <Text style={styles.priceNote}>{selectedTier.minStudents.toLocaleString()}–{selectedTier.maxStudents.toLocaleString()} students · tier price per selected billing period.</Text>}
                {billingCycle === "annually" && <Text style={styles.priceNote}>Includes a 10% discount for annual prepayment.</Text>}
                {numericStudentCount > 2000 && <Text style={styles.priceNote}>Please contact EduTrack for a custom quote.</Text>}
              </View>
              <View style={styles.priceCard}>
                <Text style={styles.section}>All enrolment tiers</Text>
                {ENROLMENT_PRICE_TIERS.map((tier) => {
                  const tierPrice = getEnrolmentPrice(tier.minStudents, billingCycle);
                  return (
                    <View key={tier.minStudents} style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>{tier.minStudents}–{tier.maxStudents} students</Text>
                      <Text style={styles.summaryValue}>{tierPrice === null ? "Custom" : formatNaira(tierPrice)}</Text>
                    </View>
                  );
                })}
                <Text style={styles.note}>Above 2,000 students: custom pricing.</Text>
              </View>
            </View>
          )}

          {step === 3 && (
            <>
              <View style={styles.panel}>
                <Text style={styles.section}>Secure administrator account</Text>
                <Text style={styles.label}>Password</Text>
                <TextInput value={password} onChangeText={setPassword} style={styles.input} secureTextEntry autoCapitalize="none" placeholder="At least 6 characters" />
                <Text style={styles.label}>Confirm password</Text>
                <TextInput value={confirmPassword} onChangeText={setConfirmPassword} style={styles.input} secureTextEntry autoCapitalize="none" placeholder="Repeat password" />
              </View>
              <View style={styles.panel}>
                <Text style={styles.section}>Registration summary</Text>
                <View style={styles.summaryRow}><Text style={styles.summaryLabel}>School</Text><Text style={styles.summaryValue}>{schoolName || "—"}</Text></View>
                <View style={styles.summaryRow}><Text style={styles.summaryLabel}>Portal</Text><Text style={styles.summaryValue}>{slug ? `${slug}.edutrack.cloud` : "—"}</Text></View>
                <View style={styles.summaryRow}><Text style={styles.summaryLabel}>Administrator</Text><Text style={styles.summaryValue}>{[firstName, lastName].filter(Boolean).join(" ") || "—"}</Text></View>
                <View style={styles.summaryRow}><Text style={styles.summaryLabel}>Students</Text><Text style={styles.summaryValue}>{numericStudentCount.toLocaleString("en-NG")}</Text></View>
                <View style={styles.summaryRow}><Text style={styles.summaryLabel}>Billing period</Text><Text style={styles.summaryValue}>{billingCycle}</Text></View>
                <View style={styles.summaryRow}><Text style={styles.summaryLabel}>Subscription</Text><Text style={styles.summaryValue}>{price === null ? "Custom quote" : formatNaira(price)}</Text></View>
                <Text style={styles.label}>How would you like to start?</Text>
                <Pressable onPress={() => setIsTrial(true)} style={[styles.option, isTrial && styles.optionActive]}>
                  <View style={styles.optionTop}><Text style={styles.optionTitle}>7-day free trial</Text><Text style={styles.optionCheck}>{isTrial ? "●" : "○"}</Text></View>
                  <Text style={styles.optionDescription}>Start using EduTrack for 7 days before choosing to pay.</Text>
                </Pressable>
                <Pressable onPress={() => setIsTrial(false)} style={[styles.option, !isTrial && styles.optionActive]}>
                  <View style={styles.optionTop}><Text style={styles.optionTitle}>Activate paid subscription</Text><Text style={styles.optionCheck}>{!isTrial ? "●" : "○"}</Text></View>
                  <Text style={styles.optionDescription}>Continue to secure Paystack checkout for {formatNaira(price)}.</Text>
                </Pressable>
              </View>
            </>
          )}

          <View style={styles.actions}>
            {step > 1 && <Pressable disabled={busy} onPress={() => { setError(""); setStep((step - 1) as 1 | 2); }} style={styles.backButton}><Text style={styles.backButtonText}>Back</Text></Pressable>}
            {step < 3 ? (
              <Pressable onPress={continueStep} style={[styles.primary, styles.actionPrimary]}><Text style={styles.primaryText}>Continue</Text></Pressable>
            ) : (
              <Pressable disabled={busy || price === null} onPress={() => void submitOnboarding()} style={[styles.primary, styles.actionPrimary, busy && styles.disabled]}>
                {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>{isTrial ? "Create school & start free trial" : "Continue to secure payment"}</Text>}
              </Pressable>
            )}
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
  brand: { color: "#06b6d4", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 7 },
  progressWrap: { marginTop: 22 },
  progressTrack: { height: 6, backgroundColor: "#DCE7ED", borderRadius: 9, overflow: "hidden" },
  progressFill: { height: 6, backgroundColor: "#06b6d4", borderRadius: 9 },
  progressLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: 9 },
  progressLabel: { color: "#94A3B8", fontSize: 9, fontWeight: "700" },
  progressLabelActive: { color: "#0E7490", fontWeight: "900" },
  panel: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 14, padding: 15, marginTop: 16 },
  section: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  label: { color: "#334155", fontSize: 11, fontWeight: "800", marginTop: 13, marginBottom: 6 },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 12, color: "#1E293B", fontSize: 12 },
  helper: { color: "#0E7490", fontSize: 10, marginTop: 5 },
  logo: { width: 110, height: 75, marginTop: 8 },
  secondary: { borderWidth: 1, borderColor: "#0E7490", borderRadius: 9, padding: 11, alignItems: "center", marginTop: 8 },
  secondaryText: { color: "#0E7490", fontSize: 11, fontWeight: "900" },
  removeLogo: { alignSelf: "flex-start", paddingVertical: 8 },
  removeLogoText: { color: "#B91C1C", fontSize: 10, fontWeight: "800" },
  priceCard: { backgroundColor: "#EFF8FC", borderRadius: 10, padding: 13, marginTop: 16 },
  priceLabel: { color: "#64748B", fontSize: 9, fontWeight: "900", letterSpacing: 0.7 },
  price: { color: "#075985", fontSize: 25, fontWeight: "900", marginTop: 5 },
  priceNote: { color: "#64748B", fontSize: 10, lineHeight: 15, marginTop: 5 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9, fontSize: 10, fontWeight: "900" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0E7490" },
  option: { borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 10, padding: 12, marginTop: 9 },
  optionActive: { borderColor: "#0E7490", backgroundColor: "#F0FAFC" },
  optionTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  optionTitle: { color: "#1E293B", fontSize: 12, fontWeight: "900" },
  optionCheck: { color: "#0E7490", fontSize: 16, fontWeight: "900" },
  optionDescription: { color: "#64748B", fontSize: 10, lineHeight: 15, marginTop: 5 },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#EEF2F6" },
  summaryLabel: { color: "#64748B", fontSize: 10 },
  summaryValue: { color: "#1E293B", fontSize: 10, fontWeight: "800", flexShrink: 1, textAlign: "right" },
  actions: { flexDirection: "row", gap: 10, marginTop: 18 },
  backButton: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 14, alignItems: "center", minWidth: 88 },
  backButtonText: { color: "#334155", fontSize: 12, fontWeight: "900" },
  primary: { backgroundColor: "#0E7490", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 10 },
  actionPrimary: { flex: 1, marginTop: 0 },
  primaryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900", textAlign: "center" },
  disabled: { opacity: 0.55 },
  note: { color: "#94A3B8", fontSize: 10, lineHeight: 16, marginTop: 12 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  successCard: { backgroundColor: "#DCFCE7", borderRadius: 14, padding: 18, marginTop: 20 },
  successTitle: { color: "#166534", fontSize: 16, fontWeight: "900" },
  successText: { color: "#166534", fontSize: 12, marginTop: 8 },
  url: { color: "#075985", fontSize: 11, fontWeight: "900", marginTop: 5, textDecorationLine: "underline" },
  back: { alignItems: "center", padding: 14 },
  backText: { color: "#0E7490", fontSize: 11, fontWeight: "800" },
});
