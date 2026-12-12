import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { apiRequest } from "@/api/client";
import { API_BASE_URL } from "@/api/config";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";
import { useFocusEffect } from "expo-router";

type SchoolBranding = { schoolName?: string; logoUrl?: string; themeColor?: string; brandColors?: { primary?: string } };

type StudentClassData = {
  class: { id: string; name: string; level?: string; code?: string } | null;
  subjects: Array<{ _id: string; name: string; code?: string; description?: string; category?: string; isCore?: boolean }>;
};

export function StudentClassesScreen() {
  const { user } = useAuth();
  const [data, setData] = useState<StudentClassData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [branding, setBranding] = useState<SchoolBranding | null>(null);
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);

  const load = useCallback(async (manual = false) => {
    if (!user?.id) return;
    if (manual) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<StudentClassData>("/student-portal/classes", { token });
      setData(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load your class.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  useFocusEffect(useCallback(() => {
    let cancelled = false;
    async function loadBranding() {
      try {
        const token = await sessionStorage.getToken();
        if (!token) return;
        const response = await apiRequest<{ branding?: SchoolBranding } | SchoolBranding>("/settings/school-profile/branding", { token });
        const resolved: SchoolBranding | null = response && "branding" in response ? response.branding ?? null : response;
        if (!cancelled) {
          setBranding(resolved);
          setLogoLoadFailed(false);
        }
      } catch {
        // Keep class and subject information available if branding cannot load.
      }
    }
    void loadBranding();
    return () => { cancelled = true; };
  }, []));

  const rawLogoUrl = branding?.logoUrl?.trim() || "";
  const logoUrl = rawLogoUrl && !/^https?:\/\//i.test(rawLogoUrl)
    ? API_BASE_URL.replace(/\/api\/?$/, "") + "/" + rawLogoUrl.replace(/^\/+/, "")
    : rawLogoUrl;
  const brandColor = branding?.brandColors?.primary || branding?.themeColor || "#0B6E99";

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}>
      <View style={styles.brandHeader}>
        {logoUrl && !logoLoadFailed ? <Image source={{ uri: logoUrl }} style={styles.brandLogo} resizeMode="contain" onError={() => setLogoLoadFailed(true)} /> : <View style={[styles.brandLogoFallback, { backgroundColor: brandColor + "18" }]}><Text style={[styles.brandInitial, { color: brandColor }]}>{(branding?.schoolName || "S").trim().charAt(0).toUpperCase()}</Text></View>}
        <Text style={styles.brand}>{branding?.schoolName || "School workspace"}</Text>
      </View>
      <Text style={styles.title}>My class and subjects</Text>
      <Text style={styles.subtitle}>Your current class placement and the subjects assigned to your class.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading && !data ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 36 }} /> :
        data?.class ? <>
          <View style={styles.classCard}>
            <Text style={styles.eyebrow}>MY CLASS</Text>
            <Text style={styles.className}>{data.class.name}</Text>
            {!!(data.class.level || data.class.code) && <Text style={styles.classMeta}>{[data.class.level, data.class.code].filter(Boolean).join(" · ")}</Text>}
          </View>
          <View style={styles.subjectHeading}>
            <Text style={styles.sectionTitle}>My subjects</Text>
            <Text style={styles.count}>{data.subjects.length}</Text>
          </View>
          {data.subjects.length ? data.subjects.map((subject) => <View key={subject._id} style={styles.subjectCard}>
            <View style={styles.subjectTop}>
              <Text style={styles.subjectName}>{subject.name}</Text>
              {!!subject.code && <Text style={styles.code}>{subject.code}</Text>}
            </View>
            <Text style={styles.meta}>{subject.isCore ? "Core subject" : (subject.category || "Subject")}</Text>
            {!!subject.description && <Text style={styles.description}>{subject.description}</Text>}
          </View>) : <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No subjects assigned yet</Text>
            <Text style={styles.subtitle}>Your school has not assigned active subjects to this class.</Text>
          </View>}
        </> : !loading && !error ? <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No class assigned</Text>
          <Text style={styles.subtitle}>Please contact your school administrator to confirm your class placement.</Text>
        </View> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 40 },
  brandHeader: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, marginBottom: 8 },
  brandLogo: { width: 58, height: 58, borderRadius: 14, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DCE6EE" },
  brandLogoFallback: { width: 58, height: 58, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  brandInitial: { fontSize: 24, fontWeight: "900" },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, fontSize: 12, marginTop: 14 },
  classCard: { backgroundColor: "#0B6E99", borderRadius: 16, padding: 20, marginTop: 20 },
  eyebrow: { color: "#CBEAF6", fontSize: 10, fontWeight: "900", letterSpacing: 1 },
  className: { color: "#FFFFFF", fontSize: 24, fontWeight: "900", marginTop: 8 },
  classMeta: { color: "#E0F2F8", fontSize: 12, marginTop: 6 },
  subjectHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 25, marginBottom: 9 },
  sectionTitle: { color: "#1E293B", fontSize: 17, fontWeight: "900" },
  count: { color: "#075985", backgroundColor: "#DFF2FA", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, fontSize: 11, fontWeight: "900" },
  subjectCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 15, marginTop: 9 },
  subjectTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  subjectName: { color: "#1E293B", fontSize: 14, fontWeight: "900", flex: 1 },
  code: { color: "#64748B", fontSize: 10, marginLeft: 8 },
  meta: { color: "#0B6E99", fontSize: 11, fontWeight: "800", marginTop: 6 },
  description: { color: "#64748B", fontSize: 12, lineHeight: 18, marginTop: 7 },
  empty: { backgroundColor: "#FFFFFF", padding: 20, borderRadius: 13, marginTop: 20 },
  emptyTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900" },
});
