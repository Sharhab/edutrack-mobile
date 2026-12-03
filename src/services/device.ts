import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import * as Device from "expo-device";

const DEVICE_ID_KEY = "edutrack.device-id";

async function getOrCreateDeviceId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  if (existing) return existing;

  // This identifier labels a device session; it is not an authentication secret.
  const generated = `edutrack-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  await SecureStore.setItemAsync(DEVICE_ID_KEY, generated);
  return generated;
}

export async function getMobileDeviceHeaders(): Promise<Record<string, string>> {
  const rawDeviceName = Device.deviceName ?? Device.modelName ?? "EduTrack mobile device";
  const deviceName = rawDeviceName.replace(/[^\\x20-\\x7E]/g, "").slice(0, 120) || "EduTrack mobile device";
  return {
    "X-Client-Type": "mobile",
    "X-Device-Id": await getOrCreateDeviceId(),
    "X-Device-Name": deviceName,
    "X-Device-Platform": Platform.OS,
  };
}
