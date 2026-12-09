import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "EduTrack",
  slug: "edutrack-mobile",
  scheme: "edutrack",
  version: "0.1.0",
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "cloud.edutrack.mobile",
  },
  android: {
    package: "cloud.edutrack.mobile",
    permissions: [],
  },
  plugins: [
    "expo-router",
    "expo-status-bar",
    "expo-secure-store",
    ["expo-local-authentication", { faceIDPermission: "EduTrack uses device biometrics to verify staff identity before clocking in or out." }],
    "expo-sqlite",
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
