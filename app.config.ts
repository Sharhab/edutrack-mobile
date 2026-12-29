import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "EduTrack",
  slug: "edutrack-mobile",
  scheme: "edutrack",
  version: "0.1.0",
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  icon: "./assets/branding/ios-app-icon-1024.png",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "cloud.edutrack.mobile",
    icon: "./assets/branding/ios-app-icon-1024.png",
  },
  android: {
    package: "cloud.edutrack.mobile",
    permissions: [],
    adaptiveIcon: {
      foregroundImage: "./assets/branding/adaptive-icon-foreground.png",
      backgroundColor: "#0B6E99",
    },
  },
  plugins: [
    "expo-router",
    "expo-status-bar",
    "expo-secure-store",
    ["expo-local-authentication", { faceIDPermission: "EduTrack uses device biometrics to verify staff identity before clocking in or out." }],
    "expo-sqlite",
    "expo-sharing",
    ["expo-image-picker", { photosPermission: "EduTrack lets school administrators select their school logo and official signature images." }],
    [
      "expo-location",
      {
        locationWhenInUsePermission: "EduTrack uses your location for authorized attendance check-ins.",
        locationAlwaysAndWhenInUsePermission: "EduTrack uses your location only for configured attendance workflows.",
      },
    ],
    [
      "expo-notifications",
      {
        color: "#0B6E99",
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    router: {
      origin: false,
    },
    eas: {
      projectId: "534ffa84-923c-4a6f-b832-7fabe1cab078",
    },
  },
};

export default config;
