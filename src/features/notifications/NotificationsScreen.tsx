import { useCallback, useEffect, useRef, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";
import { apiRequest } from "@/api/client";
import { offlineRepository } from "@/database/offlineRepository";

type NotificationItem = {
  _id: string;
  title?: string;
  message?: string;
  body?: string;
  type?: string;
  isRead?: boolean;
  createdAt?: string;
};

export function NotificationsScreen() {
  const { user } = useAuth();
  const { notificationId } = useLocalSearchParams<{ notificationId?: string }>();
  const autoReadId = useRef("");
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (manual = false) => {
    if (!user?.id) return;
    if (manual) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<NotificationItem[]>("/notifications", { token });
      let nextItems = result;
      if (notificationId && autoReadId.current !== notificationId) {
        const target = result.find((item) => item._id === notificationId);
        if (target && !target.isRead) {
          await apiRequest(`/notifications/${encodeURIComponent(notificationId)}/read`, { method: "PATCH", token });
          nextItems = result.map((item) => item._id === notificationId ? { ...item, isRead: true } : item);
        }
        autoReadId.current = notificationId;
      }
      setItems(nextItems);
      setOffline(false);
      await offlineRepository.putCache(
        { accountId: user.id, schoolId: user.schoolId },
        "notifications",
        "inbox",
        nextItems,
        10 * 60 * 1000,
      );
    } catch (caught) {
      const cached = await offlineRepository.getCache<NotificationItem[]>(
        { accountId: user.id, schoolId: user.schoolId },
        "notifications",
        "inbox",
        { allowStale: true },
      ).catch(() => null);
      if (cached) {
        setItems(cached.value);
        setOffline(true);
      } else {
        setError(caught instanceof Error ? caught.message : "Unable to load notifications.");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id, user?.schoolId, notificationId]);

  useEffect(() => { void load(); }, [load]);

  async function markRead(item: NotificationItem) {
    if (item.isRead || offline) return;
    try {
      const token = await sessionStorage.getToken();
      if (!token) return;
      await apiRequest(`/notifications/${encodeURIComponent(item._id)}/read`, {
        method: "PATCH",
        token,
      });
      const updatedItems = items.map((row) =>
        row._id === item._id ? { ...row, isRead: true } : row
      );
      setItems(updatedItems);
      if (user?.id) {
        await offlineRepository.putCache(
          { accountId: user.id, schoolId: user.schoolId },
          "notifications",
          "inbox",
          updatedItems,
          10 * 60 * 1000,
        );
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update notification.");
    }
  }

  async function markAllRead() {
    if (offline) return;
    try {
      const token = await sessionStorage.getToken();
      if (!token) return;
      await apiRequest("/notifications/read-all", { method: "PATCH", token });
      const updatedItems = items.map((row) => ({ ...row, isRead: true }));
      setItems(updatedItems);
      if (user?.id) {
        await offlineRepository.putCache(
          { accountId: user.id, schoolId: user.schoolId },
          "notifications",
          "inbox",
          updatedItems,
          10 * 60 * 1000,
        );
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update notifications.");
    }
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
    >
      <Text style={styles.brand}>EduTrack</Text>
      <View style={styles.headingRow}>
        <View style={styles.headingWrap}>
          <Text style={styles.title}>Notifications</Text>
          <Text style={styles.subtitle}>School updates and account alerts</Text>
        </View>
        <Pressable onPress={() => void markAllRead()} disabled={offline || !items.some((item) => !item.isRead)}>
          <Text style={[styles.action, (offline || !items.some((item) => !item.isRead)) && styles.disabled]}>Mark all read</Text>
        </Pressable>
      </View>
      {offline && <Text style={styles.offline}>Offline · saved notifications may be out of date</Text>}
      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading && !items.length ? (
        <ActivityIndicator color="#0B6E99" style={{ marginTop: 36 }} />
      ) : items.length ? items.map((item) => (
        <Pressable key={item._id} onPress={() => void markRead(item)} style={[styles.card, !item.isRead && styles.unread]}>
          <View style={styles.cardTop}>
            <Text style={styles.cardTitle}>{item.title || "EduTrack notification"}</Text>
            {!item.isRead && <View style={styles.dot} />}
          </View>
          {!!(item.message || item.body) && <Text style={styles.message}>{item.message || item.body}</Text>}
          <Text style={styles.date}>{item.createdAt ? new Date(item.createdAt).toLocaleString() : ""}</Text>
        </Pressable>
      )) : (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>You&apos;re all caught up</Text>
          <Text style={styles.subtitle}>New school notifications will appear here.</Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 40 },
  brand: { color: "#0B6E99", fontWeight: "900", fontSize: 17 },
  headingRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 22, marginBottom: 18 },
  headingWrap: { flex: 1 },
  title: { color: "#132D3B", fontSize: 26, fontWeight: "900" },
  subtitle: { color: "#64748B", fontSize: 13, marginTop: 5 },
  action: { color: "#0B6E99", fontWeight: "800", fontSize: 12 },
  disabled: { color: "#94A3B8" },
  offline: { color: "#8A4B08", backgroundColor: "#FFF2D8", borderRadius: 10, padding: 10, fontSize: 12, marginBottom: 12 },
  error: { color: "#B91C1C", marginBottom: 12, fontSize: 12 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 14, borderWidth: 1, borderColor: "#E2EAF0", padding: 16, marginBottom: 10 },
  unread: { borderColor: "#8BC7E0", backgroundColor: "#F8FCFE" },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardTitle: { color: "#1E293B", fontSize: 14, fontWeight: "800", flex: 1 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#0B6E99", marginLeft: 8 },
  message: { color: "#475569", fontSize: 13, lineHeight: 20, marginTop: 8 },
  date: { color: "#94A3B8", fontSize: 11, marginTop: 10 },
  empty: { backgroundColor: "#FFFFFF", padding: 22, borderRadius: 14, marginTop: 15 },
  emptyTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900" },
});
