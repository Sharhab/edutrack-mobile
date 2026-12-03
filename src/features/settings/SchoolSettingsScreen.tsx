import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { apiRequest, apiUpload } from "@/api/client";
import { sessionStorage } from "@/services/session";

type Profile = Record<string, unknown>;
const colorKeys = ["primary", "secondary", "accent", "background", "surface", "text"] as const;
type ColorKey = typeof colorKeys[number];

export function SchoolSettingsScreen() {
  const [profile, setProfile] = useState<Profile>({});
  const [colors, setColors] = useState<Record<ColorKey, string>>({
    primary: "#06B6D4", secondary: "", accent: "", background: "", surface: "", text: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [uploadingAsset, setUploadingAsset] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<{ profile: Profile }>("/settings/school-profile", { token });
      const next = result.profile ?? {};
      setProfile(next);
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
      };
      const result = await apiRequest<{ profile: Profile }>("/settings/school-profile", {
        method: "PUT", token, body: payload,
      });
      setProfile(result.profile ?? profile);
      setMessage("School profile and branding saved.");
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
        maxWidth: 1200,
        maxHeight: 1200,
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
    ["domain", "Custom domain"], ["currentSession", "Current academic session"],
    ["currentTerm", "Current academic term"],
  ] as const;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>School profile & branding</Text>
      <Text style={styles.subtitle}>Update the school's identity, academic context and color palette used across the app.</Text>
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
            {colorKeys.map((key) => (
              <View key={key}>
                <Text style={styles.label}>{key[0].toUpperCase() + key.slice(1)} color</Text>
                <View style={styles.colorRow}>
                  <View style={[styles.swatch, { backgroundColor: /^#[0-9a-fA-F]{6}$/.test(colors[key]) ? colors[key] : "#FFFFFF" }]} />
                  <TextInput value={colors[key]} onChangeText={(value) => setColors((current) => ({ ...current, [key]: value }))} style={[styles.input, styles.colorInput]} autoCapitalize="characters" placeholder="#0B6E99" />
                </View>
              </View>
            ))}
            <Text style={styles.helper}>Use HEX colors such as #0B6E99. Leave optional colors empty to use the app's defaults.</Text>
          </View>
          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>School assets</Text>
            {typeof profile.logo === "string" && !!profile.logo && <Image source={{ uri: profile.logo }} style={styles.logoPreview} resizeMode="contain" />}
            <Pressable disabled={Boolean(uploadingAsset)} onPress={() => void uploadAsset("logo")} style={styles.assetButton}>
              <Text style={styles.assetButtonText}>{uploadingAsset === "logo" ? "Uploading logo…" : "Upload school logo"}</Text>
            </Pressable>
            {!!profile.logo && <Pressable onPress={() => void deleteLogo()} style={styles.deleteAsset}><Text style={styles.deleteAssetText}>Remove school logo</Text></Pressable>}
            <Pressable disabled={Boolean(uploadingAsset)} onPress={() => void uploadAsset("principal-signature")} style={styles.assetButton}>
              <Text style={styles.assetButtonText}>{uploadingAsset === "principal-signature" ? "Uploading signature…" : "Upload principal signature"}</Text>
            </Pressable>
            <Pressable disabled={Boolean(uploadingAsset)} onPress={() => void uploadAsset("stamp")} style={styles.assetButton}>
              <Text style={styles.assetButtonText}>{uploadingAsset === "stamp" ? "Uploading stamp…" : "Upload school stamp"}</Text>
            </Pressable>
            <Text style={styles.helper}>These assets are used by supported school documents and report-card workflows.</Text>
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
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 26, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  panel: { backgroundColor: "#FFFFFF", borderRadius: 14, borderWidth: 1, borderColor: "#E2EAF0", padding: 16, marginTop: 20 },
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
