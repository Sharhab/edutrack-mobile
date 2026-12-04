import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Location from "expo-location";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type Settings = {
  location: { latitude: number | null; longitude: number | null; label: string };
  geofenceRadiusMetres: number;
  reportingTime: string;
  closingTime: string;
  lateGraceMinutes: number;
  clockInEnabled: boolean;
  clockOutRequired: boolean;
  timezone: string;
  workingDays: string[];
  configured?: boolean;
};

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

const defaults: Settings = {
  location: { latitude: null, longitude: null, label: "" },
  geofenceRadiusMetres: 100,
  reportingTime: "08:00",
  closingTime: "15:00",
  lateGraceMinutes: 15,
  clockInEnabled: true,
  clockOutRequired: true,
  timezone: "Africa/Lagos",
  workingDays: ["monday", "tuesday", "wednesday", "thursday", "friday"],
};

export function TeacherAttendanceSettingsScreen() {
  const { user } = useAuth();
  const [settings, setSettings] = useState<Settings>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<Settings>("/settings/teacher-attendance", { token });
      setSettings({ ...defaults, ...result, location: { ...defaults.location, ...result.location } });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load attendance settings.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  async function captureSchoolLocation() {
    setLocating(true);
    setError("");
    try {
      let permission = await Location.getForegroundPermissionsAsync();
      if (permission.status !== "granted") permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") throw new Error("Location permission is required to set the school GPS point.");
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setSettings((current) => ({
        ...current,
        location: {
          ...current.location,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        },
      }));
      setMessage("School GPS coordinates captured. Save settings to apply them.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to capture GPS coordinates.");
    } finally {
      setLocating(false);
    }
  }

  async function save() {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const radius = Number(settings.geofenceRadiusMetres);
      const grace = Number(settings.lateGraceMinutes);
      if (!Number.isInteger(radius) || radius < 25 || radius > 1000) {
        throw new Error("Geofence radius must be a whole number between 25 and 1,000 metres.");
      }
      if (!Number.isInteger(grace) || grace < 0 || grace > 180) {
        throw new Error("Late grace period must be a whole number between 0 and 180 minutes.");
      }
      const body: Record<string, unknown> = {
        geofenceRadiusMetres: radius,
        reportingTime: settings.reportingTime,
        closingTime: settings.closingTime,
        lateGraceMinutes: grace,
        clockInEnabled: settings.clockInEnabled,
        clockOutRequired: settings.clockOutRequired,
        timezone: settings.timezone,
        workingDays: settings.workingDays,
      };
      if (typeof settings.location.latitude === "number" && typeof settings.location.longitude === "number") {
        body.location = settings.location;
      }
      const result = await apiRequest<Settings>("/settings/teacher-attendance", {
        method: "PUT",
        token,
        body,
      });
      setSettings({ ...defaults, ...result, location: { ...defaults.location, ...result.location } });
      setMessage("Teacher attendance settings saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save attendance settings.");
    } finally {
      setSaving(false);
    }
  }

  function toggleDay(day: string) {
    setSettings((current) => ({
      ...current,
      workingDays: current.workingDays.includes(day)
        ? current.workingDays.filter((item) => item !== day)
        : [...current.workingDays, day],
    }));
  }

  if (loading) return <View style={styles.center}><ActivityIndicator color="#0B6E99" size="large" /></View>;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Staff attendance settings</Text>
      <Text style={styles.subtitle}>Configure school GPS location, geofence, reporting hours and working days.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>School GPS location</Text>
        <Text style={styles.helper}>{settings.configured ? "School location is configured." : "No school location has been configured yet."}</Text>
        <Text style={styles.coordinate}>Latitude: {settings.location.latitude ?? "Not set"}</Text>
        <Text style={styles.coordinate}>Longitude: {settings.location.longitude ?? "Not set"}</Text>
        <Text style={styles.label}>Location label</Text>
        <TextInput value={settings.location.label} onChangeText={(value) => setSettings((current) => ({ ...current, location: { ...current.location, label: value } }))} style={styles.input} placeholder="e.g. Main school gate" />
        <Pressable disabled={locating} onPress={() => void captureSchoolLocation()} style={styles.secondaryButton}>
          <Text style={styles.secondaryText}>{locating ? "Capturing location…" : "Use current GPS location"}</Text>
        </Pressable>
        <Text style={styles.label}>Geofence radius (metres)</Text>
        <TextInput value={String(settings.geofenceRadiusMetres)} onChangeText={(value) => update("geofenceRadiusMetres", Number(value) as never)} keyboardType="number-pad" style={styles.input} />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Attendance schedule</Text>
        <Text style={styles.label}>Reporting time (HH:mm)</Text>
        <TextInput value={settings.reportingTime} onChangeText={(value) => update("reportingTime", value)} style={styles.input} placeholder="08:00" />
        <Text style={styles.label}>Closing time (HH:mm)</Text>
        <TextInput value={settings.closingTime} onChangeText={(value) => update("closingTime", value)} style={styles.input} placeholder="15:00" />
        <Text style={styles.label}>Late grace period (minutes)</Text>
        <TextInput value={String(settings.lateGraceMinutes)} onChangeText={(value) => update("lateGraceMinutes", Number(value) as never)} keyboardType="number-pad" style={styles.input} />
        <Text style={styles.label}>Timezone</Text>
        <TextInput value={settings.timezone} onChangeText={(value) => update("timezone", value)} style={styles.input} />
        <View style={styles.switchRow}><Text style={styles.switchLabel}>Enable teacher clock-in</Text><Switch value={settings.clockInEnabled} onValueChange={(value) => update("clockInEnabled", value)} /></View>
        <View style={styles.switchRow}><Text style={styles.switchLabel}>Require clock-out</Text><Switch value={settings.clockOutRequired} onValueChange={(value) => update("clockOutRequired", value)} /></View>
        <Text style={styles.label}>Working days</Text>
        <View style={styles.days}>
          {DAYS.map((day) => (
            <Pressable key={day} onPress={() => toggleDay(day)}>
              <Text style={[styles.day, settings.workingDays.includes(day) && styles.dayActive]}>{day.slice(0, 3).toUpperCase()}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Pressable disabled={saving || locating} onPress={() => void save()} style={[styles.save, (saving || locating) && styles.disabled]}>
        {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>Save attendance settings</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB" },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 26, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 14, padding: 15, marginTop: 18 },
  sectionTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900" },
  helper: { color: "#64748B", fontSize: 11, marginTop: 6 },
  coordinate: { color: "#475569", fontSize: 11, marginTop: 7 },
  label: { color: "#334155", fontSize: 11, fontWeight: "800", marginTop: 14, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 12 },
  secondaryButton: { alignSelf: "flex-start", backgroundColor: "#E4F4FA", borderRadius: 9, paddingHorizontal: 12, paddingVertical: 10, marginTop: 12 },
  secondaryText: { color: "#075985", fontSize: 11, fontWeight: "900" },
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 15 },
  switchLabel: { color: "#334155", fontSize: 12, fontWeight: "700" },
  days: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  day: { color: "#64748B", backgroundColor: "#F1F5F9", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 9, fontSize: 10, fontWeight: "900" },
  dayActive: { color: "#075985", backgroundColor: "#DFF2FA" },
  save: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 20 },
  saveText: { color: "#FFFFFF", fontSize: 13, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
