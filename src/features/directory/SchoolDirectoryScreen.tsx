import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "expo-router";
import { sessionStorage } from "@/services/session";
import { offlineRepository } from "@/database/offlineRepository";

type DirectoryType = "students" | "teachers" | "parents" | "classes";
type DirectoryItem = Record<string, unknown> & { _id?: string; id?: string };

const endpoints: Record<DirectoryType, string> = {
  students: "/students",
  teachers: "/teachers",
  parents: "/parents",
  classes: "/classes",
};

function itemTitle(item: DirectoryItem, type: DirectoryType) {
  if (type === "classes") return String(item.name ?? "Unnamed class");
  const account = item.userId as Record<string, unknown> | undefined;
  const name = [item.firstName ?? account?.firstName, item.middleName, item.lastName ?? account?.lastName].filter(Boolean).join(" ");
  return name || String(item.name ?? item.email ?? account?.email ?? "Unnamed record");
}

function itemSubtitle(item: DirectoryItem, type: DirectoryType) {
  if (type === "students") return [item.admissionNumber, item.gender, (item.classId as Record<string, unknown> | undefined)?.name].filter(Boolean).join(" · ");
  if (type === "teachers") {
    const account = item.userId as Record<string, unknown> | undefined;
    return [item.employeeId, account?.email, account?.phone].filter(Boolean).join(" · ");
  }
  if (type === "parents") {
    const account = item.userId as Record<string, unknown> | undefined;
    return [account?.email, account?.phone, item.relationshipToStudent].filter(Boolean).join(" · ");
  }
  return [item.code, item.level, item.capacity ? `Capacity ${item.capacity}` : ""].filter(Boolean).join(" · ");
}

export function SchoolDirectoryScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [type, setType] = useState<DirectoryType>("students");
  const [items, setItems] = useState<DirectoryItem[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<DirectoryItem[]>(endpoints[type], { token });
      setItems(result);
      setOffline(false);
      await offlineRepository.putCache(
        { accountId: user.id, schoolId: user.schoolId },
        "school-directory",
        type,
        result,
        10 * 60 * 1000,
      );
    } catch (caught) {
      const cached = await offlineRepository.getCache<DirectoryItem[]>(
        { accountId: user.id, schoolId: user.schoolId },
        "school-directory",
        type,
        { allowStale: true },
      ).catch(() => null);
      if (cached) {
        setItems(cached.value);
        setOffline(true);
      } else {
        setError(caught instanceof Error ? caught.message : "Unable to load directory.");
      }
    } finally {
      setLoading(false);
    }
  }, [type, user?.id, user?.schoolId]);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return items;
    return items.filter((item) =>
      [itemTitle(item, type), itemSubtitle(item, type)]
        .join(" ")
        .toLowerCase()
        .includes(normalized)
    );
  }, [items, query, type]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>School directory</Text>
      <Text style={styles.subtitle}>Browse and manage your school's students, teachers, parents and classes.</Text>
      <View style={styles.tabs}>
        {(["students", "teachers", "parents", "classes"] as DirectoryType[]).map((value) => (
          <Pressable key={value} onPress={() => { setType(value); setQuery(""); }}>
            <Text style={[styles.tab, type === value && styles.tabActive]}>{value[0].toUpperCase() + value.slice(1)}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput value={query} onChangeText={setQuery} placeholder={`Search ${type}…`} style={styles.search} autoCapitalize="none" />
      {offline && <Text style={styles.offline}>Offline · saved directory may be out of date</Text>}
      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : filtered.map((item, index) => (
        <View key={String(item._id ?? item.id ?? index)} style={styles.item}>
          <Text style={styles.itemTitle}>{itemTitle(item, type)}</Text>
          {!!itemSubtitle(item, type) && <Text style={styles.itemSubtitle}>{itemSubtitle(item, type)}</Text>}
          {type === "students" && typeof item.status === "string" && <Text style={styles.status}>{item.status}</Text>}
          {type === "students" && (
            <Pressable onPress={() => router.push(`/(admin)/students/${String(item._id ?? item.id)}` as never)} style={styles.editButton}>
              <Text style={styles.editText}>Edit student</Text>
            </Pressable>
          )}
          {type === "teachers" && (
            <Pressable onPress={() => router.push(`/(admin)/teachers/${String(item._id ?? item.id)}` as never)} style={styles.editButton}>
              <Text style={styles.editText}>Edit teacher</Text>
            </Pressable>
          )}
          {type === "parents" && (
            <Pressable onPress={() => router.push(`/(admin)/parents/${String(item._id ?? item.id)}` as never)} style={styles.editButton}>
              <Text style={styles.editText}>Edit parent</Text>
            </Pressable>
          )}
          {type === "parents" && (
            <Pressable onPress={() => router.push(`/(admin)/parents/${String(item._id ?? item.id)}` as never)} style={styles.editButton}>
              <Text style={styles.editText}>Edit parent</Text>
            </Pressable>
          )}
        </View>
      ))}
      {!loading && !filtered.length && !error && <View style={styles.empty}><Text style={styles.itemTitle}>No matching records</Text><Text style={styles.subtitle}>Try another search or select a different directory.</Text></View>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  tabs: { flexDirection: "row", gap: 8, marginTop: 20 },
  tab: { color: "#64748B", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9, fontSize: 11, fontWeight: "800" },
  tabActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  search: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 11, padding: 13, marginTop: 15, color: "#1E293B", fontSize: 13 },
  offline: { color: "#8A4B08", backgroundColor: "#FFF2D8", borderRadius: 9, padding: 10, marginTop: 13, fontSize: 11 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 13, fontSize: 12 },
  editButton: { alignSelf: "flex-start", backgroundColor: "#E4F4FA", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, marginTop: 10 },
  editText: { color: "#075985", fontSize: 10, fontWeight: "900" },
  item: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 9 },
  itemTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  itemSubtitle: { color: "#64748B", fontSize: 11, marginTop: 5 },
  status: { color: "#0B6E99", fontSize: 10, fontWeight: "800", marginTop: 6, textTransform: "capitalize" },
  empty: { backgroundColor: "#FFFFFF", padding: 20, borderRadius: 12, marginTop: 18 },
});
