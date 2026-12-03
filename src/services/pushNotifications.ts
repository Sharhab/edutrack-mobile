import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { apiRequest } from "@/api/client";

export async function enablePushNotifications(token: string): Promise<void> {
  if (!Device.isDevice) {
    throw new Error("Push notifications require a physical device.");
  }

  let permission = await Notifications.getPermissionsAsync();
  if (permission.status !== "granted") {
    permission = await Notifications.requestPermissionsAsync();
  }
  if (permission.status !== "granted") {
    throw new Error("Notification permission was not granted.");
  }

  const projectId =
    Constants.easConfig?.projectId ||
    Constants.expoConfig?.extra?.eas?.projectId;

  if (!projectId) {
    throw new Error("EAS project ID is missing. Configure EAS_PROJECT_ID before enabling push notifications.");
  }

  const expoPushToken = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await apiRequest("/notifications/push-token", {
    method: "POST",
    token,
    body: { expoPushToken },
  });
}

export async function disablePushNotifications(token: string): Promise<void> {
  await apiRequest("/notifications/push-token", {
    method: "DELETE",
    token,
  });
}
