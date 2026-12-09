import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/contexts/AuthContext";
import { enablePushNotifications, disablePushNotifications } from "@/services/pushNotifications";
import { sessionStorage } from "@/services/session";
import {
  changePassword,
  listDeviceSessions,
  revokeDeviceSession,
  type DeviceSession,
} from "@/services/auth";

export function AccountSecurityScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [devices, setDevices] = useState<DeviceSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadDevices = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await listDeviceSessions(token);
      setDevices(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load signed-in devices.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadDevices(); }, [loadDevices]);

  async function revoke(device: DeviceSession) {
    setBusyId(device.id);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await revokeDeviceSession(token, device.id);
      if (device.isCurrent) {
        await sessionStorage.clear();
        router.replace("/(auth)/sign-in");
        return;
      }
      setMessage("Device session revoked.");
      await loadDevices();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to revoke device session.");
    } finally {
      setBusyId("");
    }
  }

  async function enablePush() {
    setPushBusy(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await enablePushNotifications(token);
      setMessage("Push notifications are enabled on this device.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to enable push notifications.");
    } finally {
      setPushBusy(false);
    }
  }

  async function disablePush() {
    setPushBusy(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await disablePushNotifications(token);
      setMessage("Push notifications have been disabled on this device.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to disable push notifications.");
    } finally {
      setPushBusy(false);
    }
  }

  async function submitPasswordChange() {
    setError("");
    setMessage("");
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("The new password confirmation does not match.");
      return;
    }
    if (currentPassword === newPassword) {
      setError("Choose a password different from your current password.");
      return;
    }
    setChangingPassword(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      // The backend revokes sessions and push devices only after the password is changed successfully.
      await changePassword(token, { currentPassword, newPassword });
      await sessionStorage.clear();
      setMessage("Password changed. Please sign in with your new password.");
      router.replace("/(auth)/sign-in");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to change password.");
    } finally {
      setChangingPassword(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Account security</Text>
      <Text style={styles.subtitle}>{user?.email || user?.firstName || "Your account"} · Manage device sessions and password.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Signed-in devices</Text>
          <Pressable onPress={() => void loadDevices()}><Text style={styles.refresh}>Refresh</Text></Pressable>
        </View>
        {loading ? <ActivityIndicator color="#0B6E99" style={{ marginVertical: 25 }} /> : devices.length ? devices.map((device) => (
          <View key={device.id} style={styles.device}>
            <View style={styles.deviceInfo}>
              <Text style={styles.deviceName}>{device.deviceName || "Unknown device"}</Text>
              <Text style={styles.deviceMeta}>{device.platform.toUpperCase()} · Last used {new Date(device.lastUsedAt).toLocaleString()}</Text>
              {device.isCurrent && <Text style={styles.current}>This device</Text>}
            </View>
            <Pressable disabled={busyId === device.id} onPress={() => void revoke(device)} style={styles.revoke}>
              <Text style={styles.revokeText}>{busyId === device.id ? "…" : "Revoke"}</Text>
            </Pressable>
          </View>
        )) : <Text style={styles.emptyText}>No active mobile device sessions were found.</Text>}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Push notifications</Text>
        <Text style={styles.help}>Receive school announcements and important account alerts on this device.</Text>
        <View style={styles.pushActions}>
          <Pressable disabled={pushBusy} onPress={() => void enablePush()} style={[styles.pushEnable, pushBusy && styles.disabled]}>
            <Text style={styles.pushEnableText}>{pushBusy ? "Updating…" : "Enable alerts"}</Text>
          </Pressable>
          <Pressable disabled={pushBusy} onPress={() => void disablePush()} style={[styles.pushDisable, pushBusy && styles.disabled]}>
            <Text style={styles.pushDisableText}>Disable</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Change password</Text>
        <Text style={styles.help}>Changing your password signs out all mobile devices. You will need to sign in again.</Text>
        <Text style={styles.label}>Current password</Text>
        <TextInput value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry autoCapitalize="none" style={styles.input} placeholder="Enter current password" />
        <Text style={styles.label}>New password</Text>
        <TextInput value={newPassword} onChangeText={setNewPassword} secureTextEntry autoCapitalize="none" style={styles.input} placeholder="At least 8 characters" />
        <Text style={styles.label}>Confirm new password</Text>
        <TextInput value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry autoCapitalize="none" style={styles.input} placeholder="Repeat new password" />
        <Pressable disabled={changingPassword || !currentPassword || !newPassword || !confirmPassword} onPress={() => void submitPasswordChange()} style={[styles.submit, changingPassword && styles.disabled]}>
          <Text style={styles.submitText}>{changingPassword ? "Updating…" : "Change password"}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  section: { backgroundColor: "#FFFFFF", borderRadius: 14, borderWidth: 1, borderColor: "#E2EAF0", padding: 16, marginTop: 20 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900" },
  refresh: { color: "#0B6E99", fontSize: 12, fontWeight: "800" },
  device: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: "#EDF2F6", paddingVertical: 13 },
  deviceInfo: { flex: 1, paddingRight: 10 },
  deviceName: { color: "#1E293B", fontSize: 13, fontWeight: "800" },
  deviceMeta: { color: "#94A3B8", fontSize: 10, marginTop: 5 },
  current: { color: "#166534", fontSize: 10, fontWeight: "900", marginTop: 5 },
  revoke: { borderWidth: 1, borderColor: "#FECACA", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  revokeText: { color: "#B91C1C", fontSize: 11, fontWeight: "800" },
  emptyText: { color: "#64748B", fontSize: 12, marginTop: 12 },
  pushActions: { flexDirection: "row", gap: 8, marginTop: 14 },
  pushEnable: { backgroundColor: "#0B6E99", borderRadius: 9, paddingHorizontal: 13, paddingVertical: 10 },
  pushEnableText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  pushDisable: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, paddingHorizontal: 13, paddingVertical: 10 },
  pushDisableText: { color: "#475569", fontSize: 11, fontWeight: "900" },
  help: { color: "#64748B", fontSize: 12, lineHeight: 18, marginTop: 8 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 15, marginBottom: 7 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, color: "#1E293B", fontSize: 13 },
  submit: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 15, alignItems: "center", marginTop: 18 },
  submitText: { color: "#FFFFFF", fontSize: 13, fontWeight: "900" },
  disabled: { opacity: 0.55 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
