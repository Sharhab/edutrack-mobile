import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "EduTrack",
  slug: "edutrack-mobile",
  scheme: "edutrack",
  version: "0.1.0",
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  newArchEnabled: true,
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
    "expo-secure-store",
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
      projectId: process.env.EAS_PROJECT_ID,
    },
  },
};

export default config;
