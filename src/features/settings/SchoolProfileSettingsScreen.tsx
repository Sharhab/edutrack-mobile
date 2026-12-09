import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { apiRequest } from "@/api/client";
import { API_BASE_URL } from "@/api/config";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";
import { getMobileDeviceHeaders } from "@/services/device";

type Profile = {
  schoolName?: string;
  email?: string;
  phone?: string;
  address?: string;
  principalName?: string;
  currentSession?: string;
  currentTerm?: string;
  themeColor?: string;
  motto?: string;
  logo?: string;
  logoUrl?: string;
  principalSignature?: string;
  schoolStamp?: string;
  brandColors?: Record<string, string>;
  reportCardComments?: { teacher?: string; principal?: string };
  reportCardPositionDisplay?: "all" | "top5" | "top10" | "none";
};

const colorFields = ["primary", "secondary", "accent", "background", "surface", "text"] as const;

export function SchoolProfileSettingsScreen() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<Profile>({});
  const [form, setForm] = useState({
    schoolName: "", email: "", phone: "", address: "", principalName: "",
    currentSession: "", currentTerm: "", themeColor: "#0B6E99", motto: "",
    teacherComment: "", principalComment: "", reportCardPositionDisplay: "all" as "all" | "top5" | "top10" | "none",
  });
  const [brandColors, setBrandColors] = useState<Record<string, string>>({
    primary: "#0B6E99", secondary: "#075985", accent: "#22C55E",
    background: "#F3F7FB", surface: "#FFFFFF", text: "#142B3A",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<{ profile: Profile }>("/school-profile", { token });
      const value = result.profile || {};
      setProfile(value);
      setForm({
        schoolName: value.schoolName || "",
        email: value.email || "",
        phone: value.phone || "",
        address: value.address || "",
        principalName: value.principalName || "",
        currentSession: value.currentSession || "",
        currentTerm: value.currentTerm || "",
        themeColor: value.themeColor || "#0B6E99",
        motto: value.motto || "",
        teacherComment: value.reportCardComments?.teacher || "",
        principalComment: value.reportCardComments?.principal || "",
        reportCardPositionDisplay: value.reportCardPositionDisplay || "all",
      });
      setBrandColors((current) => ({ ...current, ...(value.brandColors || {}) }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load school profile.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    if (form.schoolName.trim().length < 2) {
      setError("School name is required.");
      return;
    }
    const colors = [form.themeColor, ...Object.values(brandColors)];
    if (colors.some((color) => color && !/^#[0-9A-Fa-f]{6}$/.test(color))) {
      setError("Brand colors must use six-digit HEX values, such as #0B6E99.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest("/school-profile", {
        method: "PUT",
        token,
        body: {
          ...form,
          schoolName: form.schoolName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          address: form.address.trim(),
          principalName: form.principalName.trim(),
          currentSession: form.currentSession.trim(),
          currentTerm: form.currentTerm.trim(),
          motto: form.motto.trim(),
          reportCardComments: {
            teacher: form.teacherComment.trim(),
            principal: form.principalComment.trim(),
          },
          reportCardPositionDisplay: form.reportCardPositionDisplay,
          brandColors,
        },
      });
      setMessage("School profile and branding saved.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save school profile.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadBrandingImage(type: "principal-signature" | "stamp") {
    setError("");
    setMessage("");
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError("Allow photo library access to select the image.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      quality: 0.9,
    });
    if (result.canceled || !result.assets[0]) return;

    setUploading(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token || !API_BASE_URL) throw new Error("Please sign in again.");
      const asset = result.assets[0];
      const data = new FormData();
      data.append("image", {
        uri: asset.uri,
        name: asset.fileName || `${type}.jpg`,
        type: asset.mimeType || "image/jpeg",
      } as unknown as Blob);
      const response = await fetch(`${API_BASE_URL}/school-profile/${type}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          ...(await getMobileDeviceHeaders()),
        },
        body: data,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.success === false) throw new Error(payload.message || "Unable to upload image.");
      setMessage(type === "stamp" ? "School stamp uploaded." : "Principal signature uploaded.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to upload image.");
    } finally {
      setUploading(false);
    }
  }

  async function deleteBrandingImage(type: "principal-signature" | "stamp") {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(`/school-profile/${type}`, { method: "DELETE", token });
      setMessage(type === "stamp" ? "School stamp removed." : "Principal signature removed.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to remove image.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadLogo() {
    setError("");
    setMessage("");
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError("Allow photo library access to select the school logo.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]) return;

    setUploading(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token || !API_BASE_URL) throw new Error("Please sign in again.");
      const asset = result.assets[0];
      const formData = new FormData();
      formData.append("logo", {
        uri: asset.uri,
        name: asset.fileName || "school-logo.jpg",
        type: asset.mimeType || "image/jpeg",
      } as unknown as Blob);
      const response = await fetch(`${API_BASE_URL}/school-profile/logo`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          ...(await getMobileDeviceHeaders()),
        },
        body: formData,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.success === false) throw new Error(payload.message || "Unable to upload school logo.");
      setMessage("School logo uploaded.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to upload school logo.");
    } finally {
      setUploading(false);
    }
  }

  async function deleteLogo() {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest("/school-profile/logo", { method: "DELETE", token });
      setMessage("School logo removed.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to delete logo.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <View style={styles.center}><ActivityIndicator color="#0B6E99" size="large" /></View>;

  const logo = profile.logoUrl || profile.logo;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>School profile and branding</Text>
      <Text style={styles.subtitle}>Update your school identity, academic period display and brand colors used throughout the app.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>School logo</Text>
        <Text style={styles.helper}>{logo ? "A school logo is currently uploaded." : "No school logo has been uploaded."}</Text>
        <View style={styles.actions}>
          <Pressable disabled={uploading} onPress={() => void uploadLogo()} style={styles.primary}><Text style={styles.primaryText}>{uploading ? "Uploading…" : "Choose and upload logo"}</Text></Pressable>
          {!!logo && <Pressable disabled={saving} onPress={() => void deleteLogo()} style={styles.remove}><Text style={styles.removeText}>Remove</Text></Pressable>}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Report-card signature and stamp</Text>
        <Text style={styles.helper}>Upload or replace the principal signature and official school stamp used on generated report cards.</Text>
        <Text style={styles.label}>Principal signature</Text>
        {profile.principalSignature ? <Image source={{ uri: profile.principalSignature }} resizeMode="contain" style={styles.brandingPreview} /> : <Text style={styles.helper}>No principal signature uploaded.</Text>}
        <View style={styles.actions}>
          <Pressable disabled={uploading || saving} onPress={() => void uploadBrandingImage("principal-signature")} style={styles.primary}><Text style={styles.primaryText}>{uploading ? "Uploading…" : "Upload / replace signature"}</Text></Pressable>
          {!!profile.principalSignature && <Pressable disabled={saving || uploading} onPress={() => void deleteBrandingImage("principal-signature")} style={styles.remove}><Text style={styles.removeText}>Remove</Text></Pressable>}
        </View>
        <Text style={styles.label}>Official school stamp</Text>
        {profile.schoolStamp ? <Image source={{ uri: profile.schoolStamp }} resizeMode="contain" style={styles.brandingPreview} /> : <Text style={styles.helper}>No school stamp uploaded.</Text>}
        <View style={styles.actions}>
          <Pressable disabled={uploading || saving} onPress={() => void uploadBrandingImage("stamp")} style={styles.primary}><Text style={styles.primaryText}>{uploading ? "Uploading…" : "Upload / replace stamp"}</Text></Pressable>
          {!!profile.schoolStamp && <Pressable disabled={saving || uploading} onPress={() => void deleteBrandingImage("stamp")} style={styles.remove}><Text style={styles.removeText}>Remove</Text></Pressable>}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>School information</Text>
        {([
          ["schoolName", "School name"], ["email", "School email"], ["phone", "Phone"],
          ["address", "Address"], ["principalName", "Principal name"], ["motto", "School motto"],
          ["currentSession", "Current session label"], ["currentTerm", "Current term label"],
        ] as Array<[keyof typeof form, string]>).map(([key, label]) => (
          <View key={key}>
            <Text style={styles.label}>{label}</Text>
            <TextInput value={form[key]} onChangeText={(value) => update(key, value)} style={styles.input} autoCapitalize={key === "email" ? "none" : "sentences"} />
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Report card ranking display</Text>
        <Text style={styles.helper}>Choose which student positions are displayed on generated term and annual report cards. This does not change ranking calculations.</Text>
        <View style={styles.rankOptions}>
          {([
            ["all", "All positions"],
            ["top5", "Top 5"],
            ["top10", "Top 10"],
            ["none", "Hide positions"],
          ] as Array<[typeof form.reportCardPositionDisplay, string]>).map(([value, label]) => (
            <Pressable key={value} onPress={() => update("reportCardPositionDisplay", value)} style={[styles.rankOption, form.reportCardPositionDisplay === value && styles.rankOptionActive]}>
              <Text style={[styles.rankOptionText, form.reportCardPositionDisplay === value && styles.rankOptionTextActive]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Report card comments</Text>
        <Text style={styles.helper}>Optional school-wide overrides. Leave either field blank to keep EduTrack&apos;s automatic performance-based comment.</Text>
        <Text style={styles.label}>Class teacher comment</Text>
        <TextInput multiline maxLength={500} value={form.teacherComment} onChangeText={(value) => update("teacherComment", value)} style={[styles.input, styles.multiline]} placeholder="Enter the comment to appear on student report cards…" textAlignVertical="top" />
        <Text style={styles.label}>Principal comment</Text>
        <TextInput multiline maxLength={500} value={form.principalComment} onChangeText={(value) => update("principalComment", value)} style={[styles.input, styles.multiline]} placeholder="Enter the official principal comment…" textAlignVertical="top" />
        <Text style={styles.helper}>Each comment can contain up to 500 characters. Saving updates report cards on web and mobile.</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Brand colors</Text>
        <Text style={styles.label}>Primary theme color</Text>
        <TextInput value={form.themeColor} onChangeText={(value) => update("themeColor", value)} style={styles.input} autoCapitalize="characters" placeholder="#0B6E99" />
        {colorFields.map((key) => (
          <View key={key}>
            <Text style={styles.label}>{key} color</Text>
            <TextInput value={brandColors[key] || ""} onChangeText={(value) => setBrandColors((current) => ({ ...current, [key]: value }))} style={styles.input} autoCapitalize="characters" placeholder="#FFFFFF" />
          </View>
        ))}
      </View>

      <Pressable disabled={saving || uploading} onPress={() => void save()} style={[styles.save, (saving || uploading) && styles.disabled]}>
        {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>Save school profile</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB" },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 25, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 12, lineHeight: 19, marginTop: 6 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 15, marginTop: 16 },
  sectionTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900" },
  helper: { color: "#64748B", fontSize: 11, marginTop: 6 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 13 },
  brandingPreview: { width: "100%", height: 100, backgroundColor: "#F8FAFC", borderRadius: 8, marginTop: 8 },
  rankOptions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 13 },
  rankOption: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, paddingHorizontal: 11, paddingVertical: 10, backgroundColor: "#FFFFFF" },
  rankOptionActive: { borderColor: "#0B6E99", backgroundColor: "#DFF2FA" },
  rankOptionText: { color: "#475569", fontSize: 10, fontWeight: "800" },
  rankOptionTextActive: { color: "#075985" },
  primary: { backgroundColor: "#0B6E99", borderRadius: 9, paddingHorizontal: 12, paddingVertical: 10 },
  primaryText: { color: "#FFFFFF", fontSize: 10, fontWeight: "900" },
  remove: { borderWidth: 1, borderColor: "#FCA5A5", borderRadius: 9, paddingHorizontal: 12, paddingVertical: 10 },
  removeText: { color: "#B91C1C", fontSize: 10, fontWeight: "900" },
  label: { color: "#475569", fontSize: 11, fontWeight: "800", marginTop: 13, marginBottom: 6, textTransform: "capitalize" },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 12 },
  multiline: { minHeight: 100, textAlignVertical: "top" },
  save: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 15, alignItems: "center", marginTop: 20 },
  saveText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
