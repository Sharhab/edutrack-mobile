import { SchoolSettingsScreen } from "@/features/settings/SchoolSettingsScreen";

// Keep the legacy route, but render the single canonical school settings experience.
export default function SchoolProfileRoute() {
  return <SchoolSettingsScreen />;
}
