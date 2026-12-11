import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Location from "expo-location";
import * as LocalAuthentication from "expo-local-authentication";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type LocationPayload = { latitude: number; longitude: number; accuracyMetres?: number };
type VerificationMethod = "face" | "fingerprint" | "device_passcode";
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
  const [pinConfigured, setPinConfigured] = useState(false);
  const [staffPin, setStaffPin] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPin, setNewPin] = useState("");

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const pinStatus = await apiRequest<{ configured: boolean }>("/teacher-attendance/staff-pin/status", { token });
      setPinConfigured(Boolean(pinStatus.configured));
      const result = await apiRequest<AttendanceRecord[] | { records?: AttendanceRecord[] }>(
        "/teacher-attendance/my-attendance?limit=10",
        { token },
      );
      const rows = Array.isArray(result) ? result : result.records ?? [];
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
      setRecord(rows.find((item) => item.date === today) ?? null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load your attendance.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  async function setupPin() {
    setError("");
    setMessage("");
    if (!/^\d{6}$/.test(newPin)) {
      setError("Choose a 6-digit attendance PIN.");
      return;
    }
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest("/teacher-attendance/staff-pin", {
        method: "POST",
        token,
        body: { currentPassword, pin: newPin },
      });
      setPinConfigured(true);
      setStaffPin(newPin);
      setNewPin("");
      setCurrentPassword("");
      setMessage("Your staff attendance PIN is now configured.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to configure attendance PIN.");
    }
  }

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

  async function verifyDeviceIdentity(action: "clock-in" | "clock-out"): Promise<VerificationMethod> {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const enrolled = await LocalAuthentication.isEnrolledAsync();
    if (!hasHardware || !enrolled) {
      throw new Error("Set up Face ID, Touch ID or a fingerprint in this device's settings before using biometric attendance. On a shared phone, sign in with your own staff account first.");
    }

    const available = await LocalAuthentication.supportedAuthenticationTypesAsync();
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: action === "clock-in" ? "Verify your identity to clock in" : "Verify your identity to clock out",
      cancelLabel: "Cancel",
      disableDeviceFallback: false,
      biometricsSecurityLevel: "strong",
    });

    if (!result.success) {
      if (result.error === "user_cancel" || result.error === "system_cancel" || result.error === "app_cancel") {
        throw new Error("Identity verification was cancelled. Attendance was not recorded.");
      }
      if (result.error === "lockout") {
        throw new Error("Device authentication is temporarily locked. Unlock your phone and try again.");
      }
      throw new Error("Device identity verification failed. Attendance was not recorded.");
    }

    if (available.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) return "face";
    if (available.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) return "fingerprint";
    return "device_passcode";
  }

  async function clock(action: "clock-in" | "clock-out") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      if (!/^\d{6}$/.test(staffPin)) throw new Error("Enter your 6-digit staff attendance PIN.");
      const verificationMethod = await verifyDeviceIdentity(action);
      const location = await getLocation();
      await apiRequest(`/teacher-attendance/${action}`, {
        method: "POST",
        token,
        body: { location, verificationMethod, devicePlatform: Platform.OS === "ios" ? "ios" : "android", staffPin },
      });
      setMessage(action === "clock-in" ? "Clock-in recorded successfully." : "Clock-out recorded successfully.");
      setStaffPin("");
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
      <Text style={styles.subtitle}>Verify with Face ID, Touch ID or Android fingerprint, then confirm your school GPS location. On shared devices, each staff member must sign in with their own EduTrack account.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      {!pinConfigured ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Set up your attendance PIN</Text>
          <Text style={styles.subtitle}>Confirm your EduTrack password and create a private 6-digit PIN for shared-device attendance.</Text>
          <TextInput value={currentPassword} onChangeText={setCurrentPassword} placeholder="Current EduTrack password" secureTextEntry autoCapitalize="none" style={styles.pinInput} />
          <TextInput value={newPin} onChangeText={(value) => setNewPin(value.replace(/\D/g, "").slice(0, 6))} placeholder="New 6-digit PIN" keyboardType="number-pad" secureTextEntry maxLength={6} style={styles.pinInput} />
          <Pressable disabled={busy || currentPassword.length === 0 || newPin.length !== 6} onPress={() => void setupPin()} style={[styles.clockIn, (busy || currentPassword.length === 0 || newPin.length !== 6) && styles.disabled]}>
            <Text style={styles.buttonText}>Save attendance PIN</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Staff attendance PIN</Text>
          <TextInput value={staffPin} onChangeText={(value) => setStaffPin(value.replace(/\D/g, "").slice(0, 6))} placeholder="Enter your 6-digit PIN" keyboardType="number-pad" secureTextEntry maxLength={6} style={styles.pinInput} />
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Today&apos;s attendance</Text>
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

      <Pressable disabled={busy || loading || !pinConfigured || staffPin.length !== 6 || hasClockedIn} onPress={() => void clock("clock-in")} style={[styles.clockIn, (busy || loading || !pinConfigured || staffPin.length !== 6 || hasClockedIn) && styles.disabled]}>
        {busy && !hasClockedIn ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>{hasClockedIn ? "Clock-in recorded" : "Verify identity · Clock in"}</Text>}
      </Pressable>
      <Pressable disabled={busy || loading || !pinConfigured || staffPin.length !== 6 || !hasClockedIn || hasClockedOut} onPress={() => void clock("clock-out")} style={[styles.clockOut, (busy || loading || !pinConfigured || staffPin.length !== 6 || !hasClockedIn || hasClockedOut) && styles.disabled]}>
        <Text style={styles.clockOutText}>{hasClockedOut ? "Clock-out recorded" : "Verify identity · Clock out"}</Text>
      </Pressable>
      <Text style={styles.notice}>Your device verifies Face ID, Touch ID or fingerprint locally. EduTrack receives only the verification method, never biometric data. On shared phones, each staff member must sign in with their own EduTrack account and sign out before the next person uses the device. Face ID/fingerprint verifies the device user, not the staff account holder, so shared-device schools should also use individual account credentials and supervisor checks. GPS is checked against the school geofence online; attendance is not queued offline.</Text>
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
  pinInput: { backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 12, marginTop: 12, color: "#0F172A" },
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
