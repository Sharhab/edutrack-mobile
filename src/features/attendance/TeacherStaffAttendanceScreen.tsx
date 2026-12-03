import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Location from "expo-location";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type LocationPayload = { latitude: number; longitude: number; accuracyMetres?: number };
type AttendanceRecord = {
  _id: string;
  date: string;
  status: string;
  clockInAt?: string;
  clockOutAt?: string;
  lateMinutes?: number;
  clockInLocation?: { distanceFromSchoolMetres?: number };
};

export function TeacherStaffAttendanceScreen() {
  const { user } = useAuth();
  const [record, setRecord] = useState<AttendanceRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<AttendanceRecord[] | { records?: AttendanceRecord[] }>(
        "/teacher-attendance/my-attendance?limit=10",
        { token },
      );
      const rows = Array.isArray(result) ? result : result.records ?? [];
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
      setRecord(rows.find((item) => item.date === today) ?? rows[0] ?? null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load your attendance.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  async function getLocation(): Promise<LocationPayload> {
    const enabled = await Location.hasServicesEnabledAsync();
    if (!enabled) throw new Error("Turn on Location Services before clocking in or out.");

    let permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== "granted") {
      permission = await Location.requestForegroundPermissionsAsync();
    }
    if (permission.status !== "granted") {
      throw new Error("Location permission is required for GPS attendance.");
    }

    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    return {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      ...(typeof position.coords.accuracy === "number"
        ? { accuracyMetres: position.coords.accuracy }
        : {}),
    };
  }

  async function clock(action: "clock-in" | "clock-out") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const location = await getLocation();
      await apiRequest(`/teacher-attendance/${action}`, {
        method: "POST",
        token,
        body: { location },
      });
      setMessage(action === "clock-in" ? "Clock-in recorded successfully." : "Clock-out recorded successfully.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to record attendance.");
    } finally {
      setBusy(false);
    }
  }

  const hasClockedIn = Boolean(record?.clockInAt);
  const hasClockedOut = Boolean(record?.clockOutAt);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Staff attendance</Text>
      <Text style={styles.subtitle}>GPS-verified school clock-in and clock-out. This feature requires an active internet connection.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Today's attendance</Text>
        {loading ? <ActivityIndicator color="#0B6E99" style={{ marginVertical: 20 }} /> : record ? (
          <>
            <Text style={styles.status}>{record.status.replace("_", " ")}</Text>
            <View style={styles.row}><Text style={styles.label}>Clock-in</Text><Text style={styles.value}>{record.clockInAt ? new Date(record.clockInAt).toLocaleTimeString() : "Not recorded"}</Text></View>
            <View style={styles.row}><Text style={styles.label}>Clock-out</Text><Text style={styles.value}>{record.clockOutAt ? new Date(record.clockOutAt).toLocaleTimeString() : "Not recorded"}</Text></View>
            {typeof record.lateMinutes === "number" && <View style={styles.row}><Text style={styles.label}>Late minutes</Text><Text style={styles.value}>{record.lateMinutes}</Text></View>}
            {typeof record.clockInLocation?.distanceFromSchoolMetres === "number" && (
              <View style={styles.row}><Text style={styles.label}>Distance from school</Text><Text style={styles.value}>{record.clockInLocation.distanceFromSchoolMetres} m</Text></View>
            )}
          </>
        ) : <Text style={styles.emptyText}>No attendance record found for today.</Text>}
      </View>

      <Pressable disabled={busy || loading || hasClockedIn} onPress={() => void clock("clock-in")} style={[styles.clockIn, (busy || loading || hasClockedIn) && styles.disabled]}>
        {busy && !hasClockedIn ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>{hasClockedIn ? "Clock-in recorded" : "Clock in with GPS"}</Text>}
      </Pressable>
      <Pressable disabled={busy || loading || !hasClockedIn || hasClockedOut} onPress={() => void clock("clock-out")} style={[styles.clockOut, (busy || loading || !hasClockedIn || hasClockedOut) && styles.disabled]}>
        <Text style={styles.clockOutText}>{hasClockedOut ? "Clock-out recorded" : "Clock out with GPS"}</Text>
      </Pressable>
      <Text style={styles.notice}>Your coordinates are sent securely to EduTrack so the server can validate the school's geofence. GPS attendance is never saved to the offline queue.</Text>
      <Pressable onPress={() => void load()} style={styles.refresh}><Text style={styles.refreshText}>Refresh attendance</Text></Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 14, padding: 16, marginTop: 22 },
  cardTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900" },
  status: { alignSelf: "flex-start", color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, marginTop: 12, fontSize: 11, fontWeight: "900", textTransform: "capitalize" },
  row: { flexDirection: "row", justifyContent: "space-between", marginTop: 13 },
  label: { color: "#64748B", fontSize: 12 },
  value: { color: "#1E293B", fontSize: 12, fontWeight: "800" },
  emptyText: { color: "#64748B", fontSize: 12, marginTop: 12 },
  clockIn: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 20 },
  buttonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "900" },
  clockOut: { borderWidth: 1, borderColor: "#0B6E99", borderRadius: 11, padding: 15, alignItems: "center", marginTop: 10 },
  clockOutText: { color: "#0B6E99", fontSize: 13, fontWeight: "900" },
  disabled: { opacity: 0.45 },
  notice: { color: "#8A4B08", backgroundColor: "#FFF2D8", borderRadius: 10, padding: 12, marginTop: 18, fontSize: 11, lineHeight: 17 },
  refresh: { alignSelf: "center", padding: 12, marginTop: 8 },
  refreshText: { color: "#0B6E99", fontSize: 11, fontWeight: "800" },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
