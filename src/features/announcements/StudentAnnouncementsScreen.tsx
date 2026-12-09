import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type Announcement = {
  _id: string;
  title: string;
  message: string;
  audience?: string;
  createdAt?: string;
  createdBy?: { firstName?: string; lastName?: string } | string;
};

export function StudentAnnouncementsScreen() {
  const { user } = useAuth();
  const [items, setItems] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (manual = false) => {
    if (!user?.id) return;
    if (manual) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      // The announcements endpoint is protected and filters results by student audience.
      // Supplying the token also enables apiRequest's account-scoped offline cache.
      const rows = await apiRequest<Announcement[]>("/announcements", { token });
      setItems(Array.isArray(rows) ? rows : []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load announcements.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>School announcements</Text>
      <Text style={styles.subtitle}>Updates shared by your school for students and the whole school community.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading && !items.length ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 36 }} /> :
        items.length ? items.map((item) => {
          const author = typeof item.createdBy === "object" && item.createdBy
            ? [item.createdBy.firstName, item.createdBy.lastName].filter(Boolean).join(" ") : "";
          return <View key={item._id} style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.audience}><Text style={styles.audienceText}>{item.audience === "students" ? "STUDENTS" : "ALL SCHOOL"}</Text></View>
              <Text style={styles.date}>{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ""}</Text>
            </View>
            <Text style={styles.cardTitle}>{item.title}</Text>
            <Text style={styles.message}>{item.message}</Text>
            {!!author && <Text style={styles.author}>Posted by {author}</Text>}
          </View>;
        }) : !error && !loading ? <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No announcements yet</Text>
          <Text style={styles.subtitle}>Your school announcements will appear here when published.</Text>
        </View> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 40 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 26, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 19, marginTop: 6 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, fontSize: 12, marginTop: 14 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 15, borderWidth: 1, borderColor: "#E2EAF0", padding: 16, marginTop: 13 },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  audience: { backgroundColor: "#DFF2FA", borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5 },
  audienceText: { color: "#075985", fontSize: 9, fontWeight: "900", letterSpacing: 0.5 },
  date: { color: "#94A3B8", fontSize: 11 },
  cardTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900" },
  message: { color: "#475569", fontSize: 13, lineHeight: 21, marginTop: 8 },
  author: { color: "#94A3B8", fontSize: 11, marginTop: 13 },
  empty: { backgroundColor: "#FFFFFF", padding: 22, borderRadius: 14, marginTop: 20 },
  emptyTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900" },
});
