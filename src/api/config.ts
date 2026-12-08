const configuredApiUrl = process.env.EXPO_PUBLIC_API_BASE_URL;

// Keep mobile pointed at the same production API as the EduTrack web app.
// A local .env value can still override this for development or staging.
export const API_BASE_URL = (
  configuredApiUrl?.trim() || "https://edutrack-dpui.onrender.com/api"
).replace(/\\/+$/, "");
