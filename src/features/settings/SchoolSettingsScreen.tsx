import { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { apiRequest, apiUpload } from "@/api/client";
import { sessionStorage } from "@/services/session";

type Profile = Record<string, unknown>;
const colorKeys = ["primary", "secondary", "accent", "background", "surface", "text"] as const;
type ColorKey = typeof colorKeys[number];
const brandPresets: { name: string; colors: Record<ColorKey, string> }[] = [
  { name: "Al-Azhar Gold", colors: { primary: "#B88A24", secondary: "#171717", accent: "#D9B85B", background: "#F8F4E9", surface: "#FFFFFF", text: "#242018" } },
  { name: "Ocean Blue", colors: { primary: "#2563EB", secondary: "#172554", accent: "#38BDF8", background: "#F1F5F9", surface: "#FFFFFF", text: "#172033" } },
  { name: "Forest Green", colors: { primary: "#15803D", secondary: "#14532D", accent: "#84CC16", background: "#F0FDF4", surface: "#FFFFFF", text: "#14251A" } },
  { name: "Royal Purple", colors: { primary: "#7C3AED", secondary: "#312E81", accent: "#C4B5FD", background: "#F5F3FF", surface: "#FFFFFF", text: "#241B3B" } },
  { name: "Sunset Orange", colors: { primary: "#EA580C", secondary: "#7C2D12", accent: "#FBBF24", background: "#FFF7ED", surface: "#FFFFFF", text: "#292018" } },
  { name: "Modern Slate", colors: { primary: "#334155", secondary: "#0F172A", accent: "#06B6D4", background: "#F1F5F9", surface: "#FFFFFF", text: "#111827" } },
];
type PositionDisplay = "all" | "top5" | "top10" | "none";

export function SchoolSettingsScreen() {\n  const router = useRouter();
  const [profile, setProfile] = useState<Profile>({});
  const [colors, setColors] = useState<Record<ColorKey, string>>({
    primary: "#06B6D4", secondary: "", accent: "", background: "", surface: "", text: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [uploadingAsset, setUploadingAsset] = useState("");
  const [teacherComment, setTeacherComment] = useState("");
  const [principalComment, setPrincipalComment] = useState("");
  const [positionDisplay, setPositionDisplay] = useState<PositionDisplay>("all");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<{ profile: Profile }>("/settings/school-profile", { token });
      const next = result.profile ?? {};
      setProfile(next);
      const comments = next.reportCardComments && typeof next.reportCardComments === "object"
        ? next.reportCardComments as { teacher?: string; principal?: string }
        : {};
      setTeacherComment(comments.teacher ?? "");
      setPrincipalComment(comments.principal ?? "");
      const position = String(next.reportCardPositionDisplay ?? "all");
      setPositionDisplay((["all", "top5", "top10", "none"].includes(position) ? position : "all") as PositionDisplay);
      const palette = next.brandColors && typeof next.brandColors === "object"
        ? next.brandColors as Record<string, unknown>
        : {};
      setColors(Object.fromEntries(colorKeys.map((key) => [key, String(palette[key] ?? (key === "primary" ? next.themeColor ?? "#06B6D4" : ""))])) as Record<ColorKey, string>);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load school profile.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  function update(key: string, value: string) {
    setProfile((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    setError("");
    setMessage("");
    for (const [key, value] of Object.entries(colors)) {
      if (value && !/^#[0-9a-fA-F]{6}$/.test(value)) {
        setError(`${key} color must be a six-digit HEX value, for example #0B6E99.`);
        return;
      }
    }
    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const payload = {
        schoolName: String(profile.schoolName ?? "").trim(),
        email: String(profile.email ?? "").trim(),
        phone: String(profile.phone ?? "").trim(),
        address: String(profile.address ?? "").trim(),
        principalName: String(profile.principalName ?? "").trim(),
        motto: String(profile.motto ?? "").trim(),
        domain: String(profile.domain ?? "").trim(),
        currentSession: String(profile.currentSession ?? "").trim(),
        currentTerm: String(profile.currentTerm ?? "").trim(),
        themeColor: colors.primary || "#06B6D4",
        brandColors: Object.fromEntries(Object.entries(colors).filter(([, value]) => /^#[0-9a-fA-F]{6}$/.test(value))),
        reportCardComments: { teacher: teacherComment.trim(), principal: principalComment.trim() },
        reportCardPositionDisplay: positionDisplay,
      };
      const result = await apiRequest<{ profile: Profile }>("/settings/school-profile", {
        method: "PUT", token, body: payload,
      });
      setProfile(result.profile ?? { ...profile, ...payload });
      setMessage("School profile, branding and report-card settings saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save school settings.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadAsset(kind: "logo" | "principal-signature" | "stamp") {
    setError("");
    setMessage("");
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) throw new Error("Allow photo-library access to choose the image.");
      const selection = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.7,
      });
      if (selection.canceled || !selection.assets[0]) return;
      const asset = selection.assets[0];
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const formData = new FormData();
      formData.append(kind === "logo" ? "logo" : "image", {
        uri: asset.uri,
        name: asset.fileName ?? `${kind}.jpg`,
        type: asset.mimeType ?? "image/jpeg",
      } as unknown as Blob);
      setUploadingAsset(kind);
      const endpoint = kind === "logo" ? "/settings/school-profile/logo" : `/settings/school-profile/${kind}`;
      await apiUpload(endpoint, formData, token);
      setMessage(kind === "logo" ? "School logo uploaded." : kind === "stamp" ? "School stamp uploaded." : "Principal signature uploaded.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to upload image.");
    } finally {
      setUploadingAsset("");
    }
  }

  async function deleteLogo() {
    setError(""); setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest("/settings/school-profile/logo", { method: "DELETE", token });
      setMessage("School logo deleted.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete school logo.");
    }
  }

  const profileFields = [
    ["schoolName", "School name"], ["email", "School email"], ["phone", "Phone"],
    ["address", "Address"], ["principalName", "Principal name"], ["motto", "School motto"],
    ["domain", "Custom domain"],
  ] as const;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>School profile & branding</Text>
      <Text style={styles.subtitle}>Manage the school&apos;s identity, branding and report-card defaults. Changes are saved to the same school profile used by EduTrack web.</Text>
      <Pressable onPress={() => router.push("/(admin)/paystack-account")} style={styles.paystackLink}>
        <Text style={styles.paystackLinkTitle}>Paystack settlement account</Text>
        <Text style={styles.paystackLinkText}>Connect or check the school bank account used for online fee settlements →</Text>
      </Pressable>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 35 }} /> : (
        <>
          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>School information</Text>
            {profileFields.map(([key, label]) => (
              <View key={key}>
                <Text style={styles.label}>{label}</Text>
                <TextInput
                  value={String(profile[key] ?? "")}
                  onChangeText={(value) => update(key, value)}
                  style={[styles.input, key === "address" && styles.multiline]}
                  multiline={key === "address"}
                  autoCapitalize={key === "email" || key === "domain" ? "none" : "sentences"}
                  keyboardType={key === "email" ? "email-address" : key === "phone" ? "phone-pad" : "default"}
                />
              </View>
            ))}
            <Text style={styles.helper}>Academic session and term must match existing records configured in EduTrack.</Text>
          </View>

          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>Brand color palette</Text>
            <View style={styles.presetWrap}>
              {brandPresets.map((preset) => (
                <Pressable key={preset.name} onPress={() => setColors({ ...preset.colors })} style={styles.preset}>
                  <View style={styles.presetSwatches}>
                    {([preset.colors.primary, preset.colors.secondary, preset.colors.accent] as string[]).map((color, index) => <View key={index} style={[styles.presetDot, { backgroundColor: color }]} />)}
                  </View>
                  <Text style={styles.presetText}>{preset.name}</Text>
                </Pressable>
              ))}
            </View>
            {colorKeys.map((key) => (
              <View key={key}>
                <Text style={styles.label}>{key[0].toUpperCase() + key.slice(1)} color</Text>
                <View style={styles.colorRow}>
                  <View style={[styles.swatch, { backgroundColor: /^#[0-9a-fA-F]{6}$/.test(colors[key]) ? colors[key] : "#FFFFFF" }]} />
                  <TextInput value={colors[key]} onChangeText={(value) => setColors((current) => ({ ...current, [key]: value }))} style={[styles.input, styles.colorInput]} autoCapitalize="characters" placeholder="#0B6E99" />
                </View>
              </View>
            ))}
            <Text style={styles.helper}>Use HEX colors such as #0B6E99. Leave optional colors empty to use the app&apos;s defaults.</Text>
          </View>
          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>School assets</Text>
            {!!(profile.logoUrl || profile.logo) && <Image source={{ uri: String(profile.logoUrl || profile.logo) }} style={styles.logoPreview} resizeMode="contain" />}
            {!!profile.principalSignature && <View style={styles.assetPreview}><Text style={styles.previewLabel}>Principal signature</Text><Image source={{ uri: String(profile.principalSignature) }} style={styles.signaturePreview} resizeMode="contain" /></View>}
            {!!profile.schoolStamp && <View style={styles.assetPreview}><Text style={styles.previewLabel}>School stamp</Text><Image source={{ uri: String(profile.schoolStamp) }} style={styles.signaturePreview} resizeMode="contain" /></View>}
            <Pressable disabled={Boolean(uploadingAsset)} onPress={() => void uploadAsset("logo")} style={styles.assetButton}>
              <Text style={styles.assetButtonText}>{uploadingAsset === "logo" ? "Uploading logo…" : "Upload school logo"}</Text>
            </Pressable>
            {!!(profile.logoUrl || profile.logo) && <Pressable onPress={() => void deleteLogo()} style={styles.deleteAsset}><Text style={styles.deleteAssetText}>Remove school logo</Text></Pressable>}
            <Pressable disabled={Boolean(uploadingAsset)} onPress={() => void uploadAsset("principal-signature")} style={styles.assetButton}>
              <Text style={styles.assetButtonText}>{uploadingAsset === "principal-signature" ? "Uploading signature…" : "Upload principal signature"}</Text>
            </Pressable>
            <Pressable disabled={Boolean(uploadingAsset)} onPress={() => void uploadAsset("stamp")} style={styles.assetButton}>
              <Text style={styles.assetButtonText}>{uploadingAsset === "stamp" ? "Uploading stamp…" : "Upload school stamp"}</Text>
            </Pressable>
            <Text style={styles.helper}>These assets are used by supported school documents and report-card workflows.</Text>
          </View>
          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>Report-card settings</Text>
            <Text style={styles.helper}>Choose which students receive a class position on their report cards. Ties at the selected cutoff remain included.</Text>
            {([
              ["all", "All students", "Show class position for every student"],
              ["top5", "Top 5", "Show positions for students in the top five"],
              ["top10", "Top 10", "Show positions for students in the top ten"],
              ["none", "Hide positions", "Show averages instead of class positions"],
            ] as [PositionDisplay, string, string][]).map(([value, title, description]) => (
              <Pressable key={value} onPress={() => setPositionDisplay(value)} style={[styles.choice, positionDisplay === value && styles.choiceSelected]}>
                <View style={[styles.choiceRadio, positionDisplay === value && styles.choiceRadioSelected]} />
                <View style={styles.choiceCopy}><Text style={styles.choiceTitle}>{title}</Text><Text style={styles.choiceDescription}>{description}</Text></View>
              </Pressable>
            ))}
            <Text style={styles.label}>Class teacher comment</Text>
            <TextInput value={teacherComment} onChangeText={setTeacherComment} multiline maxLength={500} placeholder="Leave blank to use the automatic teacher comment" style={[styles.input, styles.multiline]} />
            <Text style={styles.counter}>{teacherComment.length}/500</Text>
            <Text style={styles.label}>Principal comment</Text>
            <TextInput value={principalComment} onChangeText={setPrincipalComment} multiline maxLength={500} placeholder="Leave blank to use the automatic principal comment" style={[styles.input, styles.multiline]} />
            <Text style={styles.counter}>{principalComment.length}/500</Text>
          </View>
          <Pressable disabled={saving} onPress={() => void save()} style={[styles.submit, saving && styles.disabled]}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Save school settings</Text>}
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 18, paddingTop: 22, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 26, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  paystackLink: { backgroundColor: "#E4F4FA", borderRadius: 12, borderWidth: 1, borderColor: "#B6E0F0", padding: 13, marginTop: 14 },\n  paystackLinkTitle: { color: "#075985", fontSize: 12, fontWeight: "900" },\n  paystackLinkText: { color: "#41677A", fontSize: 10, lineHeight: 16, marginTop: 4 },\n  panel: { backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1, borderColor: "#E2EAF0", padding: 16, marginTop: 18, shadowColor: "#183B56", shadowOpacity: 0.035, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  presetWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  preset: { width: "48%", minHeight: 58, borderRadius: 11, borderWidth: 1, borderColor: "#E2EAF0", padding: 9, backgroundColor: "#F8FAFC" },
  presetSwatches: { flexDirection: "row", gap: 5, marginBottom: 6 },
  presetDot: { width: 13, height: 13, borderRadius: 7 },
  presetText: { color: "#334155", fontSize: 11, fontWeight: "800" },
  assetPreview: { marginTop: 12, padding: 10, backgroundColor: "#F8FAFC", borderRadius: 10 },
  previewLabel: { color: "#64748B", fontSize: 10, fontWeight: "800", marginBottom: 6 },
  signaturePreview: { width: 150, height: 65, alignSelf: "flex-start" },
  choice: { flexDirection: "row", alignItems: "center", padding: 12, borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 11, marginTop: 9, gap: 10 },
  choiceSelected: { borderColor: "#0B6E99", backgroundColor: "#EFF8FC" },
  choiceRadio: { width: 17, height: 17, borderRadius: 9, borderWidth: 1.5, borderColor: "#94A3B8" },
  choiceRadioSelected: { borderColor: "#0B6E99", backgroundColor: "#0B6E99" },
  choiceCopy: { flex: 1 },
  choiceTitle: { color: "#1E293B", fontSize: 12, fontWeight: "900" },
  choiceDescription: { color: "#64748B", fontSize: 10, marginTop: 3 },
  counter: { color: "#94A3B8", fontSize: 10, textAlign: "right", marginTop: 4 },
  sectionTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900" },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 15, marginBottom: 7 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 12, color: "#1E293B", fontSize: 13, backgroundColor: "#FFFFFF" },
  multiline: { minHeight: 75, textAlignVertical: "top" },
  colorRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  logoPreview: { width: 120, height: 80, alignSelf: "flex-start", marginTop: 14 },
  assetButton: { backgroundColor: "#DFF2FA", borderRadius: 9, padding: 12, alignItems: "center", marginTop: 10 },
  assetButtonText: { color: "#075985", fontSize: 11, fontWeight: "900" },
  deleteAsset: { alignSelf: "flex-start", paddingVertical: 7 },
  deleteAssetText: { color: "#B91C1C", fontSize: 10, fontWeight: "800" },
  swatch: { width: 35, height: 35, borderRadius: 9, borderWidth: 1, borderColor: "#CBD5E1" },
  colorInput: { flex: 1 },
  helper: { color: "#829AB1", fontSize: 11, lineHeight: 17, marginTop: 12 },
  submit: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 22 },
  submitText: { color: "#FFFFFF", fontWeight: "900" },
  disabled: { opacity: 0.55 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
