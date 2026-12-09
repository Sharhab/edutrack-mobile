import { useEffect, useRef } from "react";
import { Stack, useRouter } from "expo-router";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as Notifications from "expo-notifications";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import type { UserRole } from "@/types/roles";

const notificationRoutes: Record<UserRole, string> = {
  school_admin: "/(admin)/notifications",
  teacher: "/(teacher)/notifications",
  student: "/(student)/notifications",
  parent: "/(parent)/notifications",
  super_admin: "/(super-admin)/notifications",
};

function RootNavigator() {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const handledResponse = useRef<string | null>(null);

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      if (!user || user.mustChangePassword) return;
      const notificationId = String(response.notification.request.content.data?.notificationId ?? response.notification.request.identifier);
      if (handledResponse.current === notificationId) return;
      handledResponse.current = notificationId;
      router.push({ pathname: notificationRoutes[user.role], params: { notificationId } } as never);
    });

    return () => subscription.remove();
  }, [router, user]);

  useEffect(() => {
    if (isLoading || !user || user.mustChangePassword) return;
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!response) return;
      const notificationId = String(response.notification.request.content.data?.notificationId ?? response.notification.request.identifier);
      if (handledResponse.current === notificationId) return;
      handledResponse.current = notificationId;
      router.push({ pathname: notificationRoutes[user.role], params: { notificationId } } as never);
    }).catch(() => {});
  }, [isLoading, user, router]);

  return <Stack screenOptions={{ headerShown: false }} />;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
