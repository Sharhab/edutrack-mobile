import { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";
import { apiRequest } from "@/api/client";
import { fetchRoleDashboard, type DashboardPayload } from "@/services/dashboard";
import { offlineRepository } from "@/database/offlineRepository";
import type { UserRole } from "@/types/roles";

type Props = { role: UserRole; title: string };
type SchoolBranding = { schoolName?: string; logoUrl?: string; motto?: string; currentSession?: string; currentTerm?: string; };

const roleDescriptions: Record<UserRole, string> = {
  school_admin: "Your school's operations, academics and finance at a glance.",
  teacher: "Your assigned classes, students and teaching activities.",
  student: "Your learning profile and academic information.",
  parent: "Your children's learning and school updates.",
  super_admin: "Platform-wide school and subscription overview.",
};

function humanize(value: string) {
  return value
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/^./, (letter) => letter.toUpperCase());
}

function displayValue(value: unknown): string | null {
  if (typeof value === "number") return value.toLocaleString();
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string") return value.length > 64 ? `${value.slice(0, 61)}…` : value;
  return null;
}

function statsFrom(data: DashboardPayload, role: UserRole): Array<[string, string]> {
  const source = data.stats && typeof data.stats === "object"
    ? data.stats as Record<string, unknown>
    : data;
  return Object.entries(source)
    .filter(([key]) => !key.toLowerCase().includes("alltime"))
    .map(([key, value]) => {
      const formatted = displayValue(value);
      return formatted ? [humanize(key), formatted] as [string, string] : null;
    })
    .filter((entry): entry is [string, string] => Boolean(entry))
    .slice(0, role === "super_admin" ? 10 : 8);
}

function listFrom(data: DashboardPayload, role: UserRole): Array<{ title: string; subtitle: string }> {
  const keys = role === "parent"
    ? ["children", "announcements"]
    : ["recentAnnouncements", "announcements", "recentTenants", "recentPayments", "children", "recentResults"];
  return keys.flatMap((key) => {
    const value = data[key];
    if (!Array.isArray(value)) return [];
    return value.map((item, index) => {
      const row = item as Record<string, unknown>;
      const personName = [row.firstName, row.lastName].filter(Boolean).join(" ");
      const school = row.schoolId && typeof row.schoolId === "object" ? row.schoolId as Record<string, unknown> : null;
      const title = String(row.title ?? row.name ?? school?.name ?? row.fullName ?? (personName || `Item ${index + 1}`));
      const subtitle = String(
        row.message || row.className || row.status || row.email || (row.amount !== undefined ? `Amount: ${String(row.amount)}` : "") || (row.createdAt ? String(row.createdAt) : "")
      );
      return {
        title: title === "undefined" || !title ? `Item ${index + 1}` : title,
        subtitle,
      };
    });
  }).slice(0, role === "parent" ? 10 : 5);
}

export function RoleDashboardScreen({ role, title }: Props) {
  const router = useRouter();
  const { user, signOut, isOfflineSession } = useAuth();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(isOfflineSession);
  const [error, setError] = useState("");
  const [schoolBranding, setSchoolBranding] = useState<SchoolBranding | null>(null);

  const load = useCallback(async (manual = false) => {
    if (!user?.id) return;
    if (manual) setRefreshing(true);
    else setLoading(true);
    setError("");

    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Your session has ended. Please sign in again.");
      const result = await fetchRoleDashboard(role, token);
      setData(result);
      if (role === "school_admin") {
        try {
          const branding = await apiRequest<{ profile?: SchoolBranding }>("/school-profile", { token });
          setSchoolBranding(branding.profile || null);
        } catch {
          // Dashboard data should remain available if the optional branding request fails.
        }
      }
      setOffline(false);
      await offlineRepository.putCache(
        { accountId: user.id, schoolId: user.schoolId },
        "role-dashboard",
        role,
        result,
        5 * 60 * 1000,
      );
    } catch (caught) {
      const cached = await offlineRepository.getCache<DashboardPayload>(
        { accountId: user.id, schoolId: user.schoolId },
        "role-dashboard",
        role,
        { allowStale: true },
      ).catch(() => null);
      if (cached) {
        setData(cached.value);
        setOffline(true);
      } else {
        setError(caught instanceof Error ? caught.message : "Unable to load dashboard.");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [role, user?.id, user?.schoolId]);

  useEffect(() => { void load(); }, [load]);

  // The student endpoint returns a profile, not dashboard metrics. Keep those fields in the profile panel.
  const stats = data && role !== "student" ? statsFrom(data, role) : [];
  const items = data ? listFrom(data, role) : [];
  const profile = data && role === "student" ? data : null;
  const firstName = user?.firstName || "there";
  const shortcuts: Array<{ label: string; href: string }> = [];
  if (role === "school_admin") {
    shortcuts.push(
      { label: "CBT exams", href: "./exams" },
      { label: "Create exam", href: "./create-exam" },
      { label: "Finance", href: "./finance" },
      { label: "Billing & subscription", href: "./billing" },
      { label: "Fee management", href: "./fee-management" },
      { label: "Directory", href: "./directory" },
      { label: "Enroll student", href: "./enroll-student" },
      { label: "Import students (CSV)", href: "./import-students" },
      { label: "Reset student / teacher password", href: "./reset-credentials" },
      { label: "Student login accounts", href: "./student-accounts" },
      { label: "Add teacher", href: "./add-teacher" },
      { label: "Add parent", href: "./add-parent" },
      { label: "Bulk import parents", href: "./bulk-parents" },
      { label: "Classes", href: "./classes" },
      { label: "Bulk import classes", href: "./bulk-classes" },
      { label: "Subjects", href: "./subjects" },
      { label: "Academic periods", href: "./academic-periods" },
      { label: "Trait assessment", href: "./traits" },
      { label: "School profile", href: "./school-profile" },
      { label: "Results", href: "./results" },
      { label: "Trait assessments", href: "./trait-assessments" },
      { label: "Form Master portal", href: "./form-master" },
      { label: "AI lesson notes", href: "./lesson-notes" },
      { label: "Grading scale", href: "./grading-scale" },
      { label: "School profile & branding", href: "./settings" },
      { label: "Announcements", href: "./announcements" },
      { label: "Student attendance monitoring", href: "./attendance" },
      { label: "Staff attendance settings", href: "./teacher-attendance-settings" },
    );
  } else if (role === "teacher") {
    shortcuts.push(
      { label: "Class register", href: "./attendance" },
      { label: "Staff clock-in", href: "./staff-attendance" },
      { label: "Timetable", href: "./timetable" },
      { label: "Enter results", href: "./results" },
      { label: "Trait assessments", href: "./trait-assessments" },
      { label: "Trait assessment", href: "./traits" },
    );
  } else if (role === "student") {
    shortcuts.push(
      { label: "Timetable", href: "./timetable" },
      { label: "Results", href: "./results" },
      { label: "Report card", href: "./report-card" },
      { label: "CBT exams", href: "./exams" },
      { label: "My class & subjects", href: "./classes" },
      { label: "Announcements", href: "./announcements" },
    );
  } else if (role === "parent") {
    shortcuts.push(
      { label: "Fees & balances", href: "./finance" },
      { label: "Pay invoices", href: "./payments" },
      { label: "Timetable", href: "./timetable" },
      { label: "Academic results", href: "./results" },
      { label: "Report cards", href: "./report-card" },
      { label: "Notifications", href: "./notifications" },
    );
  } else if (role === "super_admin") {
    shortcuts.push({ label: "Schools", href: "./schools" }, { label: "School monitoring", href: "./monitoring" }, { label: "Subscriptions", href: "./subscriptions" }, { label: "Payments", href: "./payments" });
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
    >
      <View style={styles.topBar}>
        <View style={styles.identity}>
          {schoolBranding?.logoUrl ? (
            <Image source={{ uri: schoolBranding.logoUrl }} style={styles.schoolLogo} resizeMode="contain" />
          ) : (
            <View style={styles.logoFallback}><Text style={styles.logoFallbackText}>{(schoolBranding?.schoolName || "EduTrack").slice(0, 1).toUpperCase()}</Text></View>
          )}
          <View style={styles.identityText}>
            <Text numberOfLines={1} style={styles.schoolName}>{schoolBranding?.schoolName || "EduTrack"}</Text>
            <Text style={styles.eyebrow}>{humanize(role)}</Text>
          </View>
        </View>
      </View>
      <View style={styles.actionBar}>
        <Pressable onPress={() => router.push("./notifications" as never)} style={styles.actionButton}>
          <Text style={styles.actionText}>Alerts</Text>
        </Pressable>
        <Pressable onPress={() => router.push("/account-security" as never)} style={styles.actionButton}>
          <Text style={styles.actionText}>Security</Text>
        </Pressable>
        <Pressable onPress={() => void signOut()} style={styles.signOut}>
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </View>

      <View style={styles.hero}>
        <Text style={styles.greeting}>Hello, {firstName}</Text>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{roleDescriptions[role]}</Text>
        {(offline || isOfflineSession) && (
          <View style={styles.offlinePill}><Text style={styles.offlineText}>Offline · showing saved information</Text></View>
        )}
      </View>

      {shortcuts.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quick access</Text>
          <View style={styles.shortcuts}>
            {shortcuts.map((item) => (
              <Pressable key={`${item.href}-${item.label}`} onPress={() => router.push(item.href as never)} style={styles.shortcut}>
                <Text style={styles.shortcutText}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {loading && !data ? (
        <View style={styles.loading}><ActivityIndicator size="large" color="#0B6E99" /><Text style={styles.muted}>Loading your workspace…</Text></View>
      ) : error && !data ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Dashboard unavailable</Text>
          <Text style={styles.muted}>{error}</Text>
          <Pressable onPress={() => void load(true)} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable>
        </View>
      ) : (
        <>
          {stats.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Overview</Text>
              <View style={styles.grid}>
                {stats.map(([label, value]) => (
                  <View key={label} style={styles.statCard}>
                    <Text style={styles.statValue}>{value}</Text>
                    <Text style={styles.statLabel}>{label}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {profile && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Student profile</Text>
              <View style={styles.panel}>
                <ProfileRow label="Full name" value={profile.fullName} />
                <ProfileRow label="Admission number" value={profile.admissionNumber} />
                <ProfileRow label="Gender" value={profile.gender} />
                <ProfileRow label="Class" value={(profile.class as Record<string, unknown> | null)?.name} />
              </View>
            </View>
          )}

          {items.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                {role === "parent" ? "Children and updates" : role === "super_admin" ? "Recent schools and activity" : "Recent updates"}
              </Text>
              <View style={styles.panel}>
                {items.map((item, index) => (
                  <View key={`${item.title}-${index}`} style={[styles.listItem, index > 0 && styles.listDivider]}>
                    <Text style={styles.itemTitle}>{item.title}</Text>
                    {!!item.subtitle && <Text style={styles.itemSubtitle}>{item.subtitle}</Text>}
                  </View>
                ))}
              </View>
            </View>
          )}

          {!stats.length && !items.length && !profile && (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Your workspace is ready</Text>
              <Text style={styles.muted}>There is no dashboard information to display yet.</Text>
            </View>
          )}
        </>
      )}

      <Text style={styles.footer}>EduTrack · Secure school management</Text>
    </ScrollView>
  );
}

function ProfileRow({ label, value }: { label: string; value: unknown }) {
  const textValue = displayValue(value) ?? "Not available";
  return (
    <View style={styles.profileRow}>
      <Text style={styles.profileLabel}>{label}</Text>
      <Text style={styles.profileValue}>{textValue}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { paddingHorizontal: 18, paddingTop: 38, paddingBottom: 40 },
  topBar: { flexDirection: "row", alignItems: "center", minHeight: 58 },
  identity: { flexDirection: "row", alignItems: "center", flex: 1, minWidth: 0, gap: 11 },
  schoolLogo: { width: 48, height: 48, borderRadius: 12, backgroundColor: "#FFFFFF" },
  logoFallback: { width: 48, height: 48, borderRadius: 12, backgroundColor: "#DCEFF7", alignItems: "center", justifyContent: "center" },
  logoFallbackText: { color: "#0B6E99", fontSize: 22, fontWeight: "900" },
  identityText: { flex: 1, minWidth: 0 },
  schoolName: { color: "#0B6E99", fontSize: 17, fontWeight: "900", letterSpacing: 0.1 },

  eyebrow: { color: "#64748B", fontSize: 11, fontWeight: "700", marginTop: 3, textTransform: "uppercase" },
  actionBar: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 8, marginTop: 10, marginBottom: 4 },
  actionButton: { backgroundColor: "#E5F2F8", paddingHorizontal: 13, paddingVertical: 9, borderRadius: 10 },
  actionText: { color: "#075985", fontSize: 12, fontWeight: "800" },
  signOut: { backgroundColor: "#E8F1F7", paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10 },
  signOutText: { color: "#0B6E99", fontSize: 12, fontWeight: "800" },
  hero: { backgroundColor: "#0B6E99", borderRadius: 20, padding: 22, marginTop: 17 },
  greeting: { color: "#CBEAF6", fontSize: 13, fontWeight: "700" },
  title: { color: "#FFFFFF", fontSize: 25, fontWeight: "900", marginTop: 7 },
  description: { color: "#E0F2F8", fontSize: 13, lineHeight: 20, marginTop: 8 },
  offlinePill: { alignSelf: "flex-start", backgroundColor: "#FFF2D8", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20, marginTop: 13 },
  offlineText: { color: "#8A4B08", fontSize: 11, fontWeight: "800" },
  section: { marginTop: 25 },
  sectionTitle: { color: "#142B3A", fontSize: 17, fontWeight: "900", marginBottom: 12 },
  shortcuts: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 10 },
  shortcut: { width: "48%", minHeight: 58, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 13, paddingHorizontal: 13, paddingVertical: 12, justifyContent: "center" },
  shortcutText: { color: "#0B6E99", fontSize: 12, lineHeight: 17, fontWeight: "800" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  statCard: { width: "48%", flexGrow: 1, minHeight: 92, backgroundColor: "#FFFFFF", borderRadius: 15, padding: 15, borderWidth: 1, borderColor: "#E2EAF0" },
  statValue: { color: "#0B6E99", fontSize: 23, fontWeight: "900" },
  statLabel: { color: "#64748B", fontSize: 12, fontWeight: "700", marginTop: 6 },
  panel: { backgroundColor: "#FFFFFF", borderRadius: 15, borderWidth: 1, borderColor: "#E2EAF0", paddingHorizontal: 15 },
  listItem: { paddingVertical: 14 },
  listDivider: { borderTopWidth: 1, borderTopColor: "#EDF2F6" },
  itemTitle: { color: "#1E293B", fontSize: 14, fontWeight: "800" },
  itemSubtitle: { color: "#64748B", fontSize: 12, lineHeight: 18, marginTop: 4 },
  profileRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#EDF2F6" },
  profileLabel: { color: "#64748B", fontSize: 12 },
  profileValue: { color: "#1E293B", fontSize: 12, fontWeight: "800", maxWidth: "58%", textAlign: "right" },
  loading: { padding: 35, alignItems: "center", gap: 12 },
  muted: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 15, padding: 20, marginTop: 22, borderWidth: 1, borderColor: "#E2EAF0" },
  emptyTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900" },
  retry: { alignSelf: "flex-start", backgroundColor: "#0B6E99", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, marginTop: 14 },
  retryText: { color: "#FFFFFF", fontWeight: "800" },
  footer: { color: "#94A3B8", textAlign: "center", fontSize: 11, marginTop: 32 },
});
