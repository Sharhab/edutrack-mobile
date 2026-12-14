import { useCallback, useEffect, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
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
import { API_BASE_URL } from "@/api/config";
import { fetchRoleDashboard, type DashboardPayload } from "@/services/dashboard";
import { offlineRepository } from "@/database/offlineRepository";
import type { UserRole } from "@/types/roles";

type Props = { role: UserRole; title: string };
type SchoolBranding = { schoolName?: string; logoUrl?: string; principalName?: string; motto?: string; currentSession?: string; currentTerm?: string; themeColor?: string; brandColors?: { primary?: string; secondary?: string; accent?: string; background?: string; surface?: string; text?: string } };
type AcademicSession = { _id: string; name: string; isCurrent?: boolean };
type AcademicTerm = { _id: string; name: string; isCurrent?: boolean; order?: number };
type BillingReminder = { subscriptionStatus?: string; daysLeft?: number | null; trialEndsAt?: string | null; subscriptionExpiresAt?: string | null; studentPlan?: { studentCount: number; currentPlan: string; planLimit: number | null; requiredPlan: string | null; needsPlanUpgrade: boolean } };
function responseList<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === "object") {
    const row = value as Record<string, unknown>;
    if (Array.isArray(row.sessions)) return row.sessions as T[];
    if (Array.isArray(row.terms)) return row.terms as T[];
  }
  return [];
}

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
  const money = (value: unknown) => `₦${Number(value || 0).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
  if (role === "school_admin") {
    // Match the web dashboard's academic and finance KPIs.
    return [
      ["Students", displayValue(source.students) ?? "0"],
      ["Teachers", displayValue(source.teachers) ?? "0"],
      ["Parents", displayValue(source.parents) ?? "0"],
      ["Classes", displayValue(source.classes) ?? "0"],
      ["Subjects", displayValue(source.subjects) ?? "0"],
      ["Attendance today", displayValue(source.attendance) ?? "0"],
      ["Total revenue", money(source.revenue)],
      ["Expected revenue", money(source.expected)],
      ["Outstanding fees", money(source.outstanding)],
      ["Invoices", displayValue(source.invoicesTotal) ?? "0"],
      ["Paid invoices", displayValue(source.invoicesPaid) ?? "0"],
      ["Pending invoices", displayValue(source.invoicesPending) ?? "0"],
      ["Total payments", displayValue(source.paymentsTotal) ?? "0"],
    ];
  }
  if (role === "parent") {
    // Distinguish the all-term debt (including arrears) from the active
    // session/term debt so parents do not mistake old balances for new fees.
    return [
      ["Children", displayValue(source.totalChildren) ?? "0"],
      ["Total paid (all terms)", money(source.totalPaid)],
      ["Total outstanding (all terms)", money(source.totalOutstanding)],
      ["Current-term paid", money(source.currentTermPaid)],
      ["Current-term outstanding", money(source.currentTermOutstanding)],
    ];
  }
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
    const visibleRows = role === "parent" ? value.slice(0, 5) : value;
    return visibleRows.map((item, index) => {
      const row = item as Record<string, unknown>;
      const personName = [row.firstName, row.middleName, row.lastName].filter(Boolean).join(" ");
      const school = row.schoolId && typeof row.schoolId === "object" ? row.schoolId as Record<string, unknown> : null;
      const student = row.studentId && typeof row.studentId === "object" ? row.studentId as Record<string, unknown> : null;
      const subject = row.subjectId && typeof row.subjectId === "object" ? row.subjectId as Record<string, unknown> : null;
      const resultStudentName = student
        ? [student.firstName, student.middleName, student.lastName].filter(Boolean).join(" ")
        : "";
      const title = String(key === "recentResults"
        ? (resultStudentName || row.studentName || "Student result")
        : row.title ?? row.name ?? school?.name ?? row.fullName ?? (personName || `Item ${index + 1}`));
      const childFinance = row.finance && typeof row.finance === "object"
        ? row.finance as Record<string, unknown>
        : null;
      const currentTermFinance = row.currentTermFinance && typeof row.currentTermFinance === "object"
        ? row.currentTermFinance as Record<string, unknown>
        : null;
      const money = (amount: unknown) =>
        `₦${Number(amount || 0).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
      const subtitle = key === "recentResults"
        ? [
            String(subject?.name || row.subjectName || "Subject not specified"),
            row.total !== undefined ? `Score: ${String(row.total)}` : "",
            row.grade ? `Grade: ${String(row.grade)}` : "",
            row.status ? `Status: ${String(row.status)}` : "",
          ].filter(Boolean).join(" · ")
        : role === "parent" && key === "children"
          ? [
              row.className ? String(row.className) : "",
              row.attendanceRate !== undefined ? `Attendance ${String(row.attendanceRate)}%` : "",
              childFinance ? `Outstanding (all terms): ${money(childFinance.totalOutstanding)}` : "",
              currentTermFinance ? `Current term: ${money(currentTermFinance.totalOutstanding)} outstanding` : "",
            ].filter(Boolean).join(" · ")
          : [
              String(row.message || row.description || row.body || row.className || row.status || row.email || (row.amount !== undefined ? `Amount: ${String(row.amount)}` : "")),
              row.createdAt ? new Date(String(row.createdAt)).toLocaleDateString() : "",
            ].filter(Boolean).join(" · ");
      return {
        title: role === "parent" && key === "announcements" ? `Announcement: ${title}` : title === "undefined" || !title ? `Item ${index + 1}` : title,
        subtitle,
      };
    });
  }).slice(0, role === "parent" ? 10 : 5);
}

export function RoleDashboardScreen({ role, title }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, signOut, isOfflineSession } = useAuth();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(isOfflineSession);
  const [error, setError] = useState("");
  const [schoolBranding, setSchoolBranding] = useState<SchoolBranding | null>(null);
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);
  const [brandingError, setBrandingError] = useState("");
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [terms, setTerms] = useState<AcademicTerm[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [selectedTermId, setSelectedTermId] = useState("");
  const [periodsLoading, setPeriodsLoading] = useState(false);
  const [billingReminder, setBillingReminder] = useState<BillingReminder | null>(null);

  useEffect(() => {
    if (role !== "school_admin") return;
    let cancelled = false;
    async function loadSessions() {
      setPeriodsLoading(true);
      try {
        const token = await sessionStorage.getToken();
        if (!token) throw new Error("Your session has ended. Please sign in again.");
        const result = await apiRequest<unknown>("/sessions", { token });
        const list = responseList<AcademicSession>(result);
        if (cancelled) return;
        setSessions(list);
        const current = list.find((item) => item.isCurrent) || list[0];
        setSelectedSessionId(current?._id || "");
      } catch {
        if (!cancelled) setError("Unable to load academic sessions. Check your connection and retry.");
      } finally {
        if (!cancelled) setPeriodsLoading(false);
      }
    }
    void loadSessions();
    return () => { cancelled = true; };
  }, [role]);

  useEffect(() => {
    if (role !== "school_admin" || !selectedSessionId) return;
    let cancelled = false;
    async function loadTerms() {
      setPeriodsLoading(true);
      setTerms([]);
      setSelectedTermId("");
      try {
        const token = await sessionStorage.getToken();
        if (!token) throw new Error("Your session has ended. Please sign in again.");
        const result = await apiRequest<unknown>(
          `/terms?sessionId=${encodeURIComponent(selectedSessionId)}`,
          { token },
        );
        const list = responseList<AcademicTerm>(result);
        if (cancelled) return;
        setTerms(list);
        const sessionIsCurrent = sessions.find((item) => item._id === selectedSessionId)?.isCurrent;
        const fallback = sessionIsCurrent ? list[0] : list[list.length - 1];
        const current = list.find((item) => item.isCurrent) || fallback;
        setSelectedTermId(current?._id || "");
      } catch {
        if (!cancelled) setError("Unable to load terms for this academic session.");
      } finally {
        if (!cancelled) setPeriodsLoading(false);
      }
    }
    void loadTerms();
    return () => { cancelled = true; };
  }, [role, selectedSessionId, sessions]);

  useFocusEffect(useCallback(() => {
    if (!["school_admin", "teacher", "parent", "student"].includes(role)) return;
    let cancelled = false;
    async function loadBranding() {
      try {
        setBrandingError("");
        const token = await sessionStorage.getToken();
        if (!token) throw new Error("Your sign-in session is unavailable. Sign in again.");
        const response = await apiRequest<{ branding?: SchoolBranding } | SchoolBranding>("/settings/school-profile/branding", { token });
        const payload = response as { branding?: SchoolBranding };
        const branding = payload?.branding && typeof payload.branding === "object"
          ? payload.branding
          : response as SchoolBranding;
        if (!cancelled) {
          if (branding && (branding.schoolName || branding.logoUrl || branding.themeColor || branding.brandColors)) {
            setSchoolBranding(branding);
            setLogoLoadFailed(false);
          } else {
            setSchoolBranding(null);
            setBrandingError("School branding was returned without school details. Pull down to retry.");
          }
        }
      } catch (caught) {
        if (!cancelled) {
          setBrandingError(caught instanceof Error ? caught.message : "Unable to load school branding. Pull down to retry.");
        }
      }
    }
    void loadBranding();
    return () => { cancelled = true; };
  }, [role, user?.id, user?.schoolId]));

  useEffect(() => {
    if (role !== "school_admin") {
      setBillingReminder(null);
      return;
    }
    let cancelled = false;
    async function loadBillingReminder() {
      try {
        const token = await sessionStorage.getToken();
        if (!token) return;
        const subscription = await apiRequest<BillingReminder>("/billing/current", { token });
        if (!cancelled) setBillingReminder(subscription);
      } catch {
        // Billing reminder is supplementary; never block the school dashboard.
      }
    }
    void loadBillingReminder();
    return () => { cancelled = true; };
  }, [role, user?.id, user?.schoolId]);

  const load = useCallback(async (manual = false) => {
    if (!user?.id) return;
    if (role === "school_admin" && (!selectedSessionId || !selectedTermId)) return;
    if (!user?.id) return;
    if (manual) setRefreshing(true);
    else setLoading(true);
    setError("");

    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Your session has ended. Please sign in again.");
      const result = role === "school_admin"
        ? await apiRequest<DashboardPayload>(`/dashboard/school-admin?sessionId=${encodeURIComponent(selectedSessionId)}&termId=${encodeURIComponent(selectedTermId)}`, { token })
        : await fetchRoleDashboard(role, token);
      setData(result);
      setOffline(false);
      await offlineRepository.putCache(
        { accountId: user.id, schoolId: user.schoolId },
        "role-dashboard",
        role === "school_admin" ? `${role}:${selectedSessionId}:${selectedTermId}` : role,
        result,
        5 * 60 * 1000,
      );
    } catch (caught) {
      const cached = await offlineRepository.getCache<DashboardPayload>(
        { accountId: user.id, schoolId: user.schoolId },
        "role-dashboard",
        role === "school_admin" ? `${role}:${selectedSessionId}:${selectedTermId}` : role,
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
  }, [role, user?.id, user?.schoolId, selectedSessionId, selectedTermId]);

  useEffect(() => {
    if (role !== "school_admin") {
      void load();
      return;
    }

    if (selectedSessionId && selectedTermId) {
      void load();
      return;
    }

    // Do not leave the dashboard spinner running when a school has no
    // academic session/term yet (or when the period request fails).
    if (!periodsLoading) setLoading(false);
  }, [load, role, selectedSessionId, selectedTermId, periodsLoading]);

  // The student endpoint returns a profile, not dashboard metrics. Keep those fields in the profile panel.
  const stats = data && role !== "student" ? statsFrom(data, role) : [];
  const studentPlan = billingReminder?.studentPlan;
  const showStudentPlanReminder = role === "school_admin" && studentPlan?.needsPlanUpgrade === true && Boolean(studentPlan.requiredPlan);
  const planLabel = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
  const billingStatus = String(billingReminder?.subscriptionStatus || "").toLowerCase();
  const billingDaysLeft = billingReminder?.daysLeft;
  const billingExpired = ["expired", "blocked"].includes(billingStatus) ||
    (billingDaysLeft !== null && billingDaysLeft !== undefined && billingDaysLeft <= 0);
  const showBillingReminder = role === "school_admin" && (
    billingExpired ||
    (billingDaysLeft !== null && billingDaysLeft !== undefined && billingDaysLeft <= 7)
  );
  const billingExpiryDate = billingReminder?.subscriptionStatus === "trial"
    ? billingReminder?.trialEndsAt
    : billingReminder?.subscriptionExpiresAt;
  const formattedBillingExpiry = billingExpiryDate && !Number.isNaN(new Date(billingExpiryDate).getTime())
    ? new Date(billingExpiryDate).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })
    : null;
  const billingReminderHeading = billingExpired
    ? billingStatus === "trial" ? "Your free trial has expired" : "Your subscription has expired"
    : billingStatus === "trial"
      ? billingDaysLeft === 1 ? "Your free trial ends tomorrow" : "Your free trial is ending soon"
      : "Your subscription is ending soon";
  const billingReminderMessage = billingExpired
    ? "Your trial period has ended. Upgrade your school plan to restore or continue access to EduTrack features."
    : billingStatus === "trial"
      ? `Your free trial ends in ${billingDaysLeft} day${billingDaysLeft === 1 ? "" : "s"}. Upgrade now to prepare for uninterrupted access.`
      : `Your subscription expires in ${billingDaysLeft} day${billingDaysLeft === 1 ? "" : "s"}. Renew now to prepare for uninterrupted access.`;
  const isSchoolAdmin = role === "school_admin";
  const brandColor = schoolBranding?.brandColors?.primary || schoolBranding?.themeColor || "#0B6E99";
  const rawLogoUrl = schoolBranding?.logoUrl?.trim() || "";
  const schoolLogoUrl = rawLogoUrl && !/^https?:\/\//i.test(rawLogoUrl)
    ? `${API_BASE_URL.replace(/\/api\/?$/, "")}/${rawLogoUrl.replace(/^\/+/, "")}`
    : rawLogoUrl;
  // Keep the dashboard header consistent across teacher, parent and student roles.
  // Student pages that need the full session/term records still use academic-context.
  const displayedSession = schoolBranding?.currentSession;
  const displayedTerm = schoolBranding?.currentTerm;
  const items = data ? listFrom(data, role) : [];
  const dashboardStats = data?.stats && typeof data.stats === "object"
    ? data.stats as Record<string, unknown>
    : {};
  const formatMoney = (value: unknown) =>
    `₦${Number(value || 0).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
  const profile = data && role === "student" ? data : null;
  const firstName = user?.firstName || "there";
  const shortcuts: Array<{ label: string; href: string }> = [];
  if (role === "school_admin") {
    shortcuts.push(
      { label: "Generate report cards", href: "./report-cards" },
      { label: "Smart data import", href: "./import-students" },
      { label: "CBT exams", href: "./exams" },
      { label: "Create exam", href: "./create-exam" },
      { label: "Finance", href: "./finance" },
      { label: "Billing & subscription", href: "./billing" },
      { label: "Business workspaces", href: "./businesses" },
      { label: "Fee management", href: "./fee-management" },
      { label: "Directory", href: "./directory" },
      { label: "Enroll student", href: "./enroll-student" },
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
      { label: "Results assessment scheme", href: "./result-scheme" },
      { label: "School profile & branding", href: "./settings" },
      { label: "Announcements", href: "./announcements" },
      { label: "Student attendance monitoring", href: "./attendance" },
      { label: "Staff attendance monitoring", href: "./teacher-attendance" },
      { label: "Staff attendance settings", href: "./teacher-attendance-settings" },
    );
  } else if (role === "teacher") {
    shortcuts.push(
      { label: "Class register", href: "./attendance" },
      { label: "Staff clock-in", href: "./staff-attendance" },
      { label: "Timetable", href: "./timetable" },
      { label: "Enter results", href: "./results" },
      { label: "Report cards", href: "./report-cards" },
      { label: "Trait assessments", href: "./trait-assessments" },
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
      { label: "Attendance history", href: "./attendance" },
      { label: "Pay invoices", href: "./payments" },
      { label: "Timetable", href: "./timetable" },
      { label: "Academic results", href: "./results" },
      { label: "Report cards", href: "./report-card" },
      { label: "Announcements", href: "./announcements" },
      { label: "Notifications", href: "./notifications" },
    );
  } else if (role === "super_admin") {
    shortcuts.push({ label: "Schools", href: "./schools" }, { label: "School monitoring", href: "./monitoring" }, { label: "Subscriptions", href: "./subscriptions" }, { label: "Payments", href: "./payments" });
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
    >
      <View style={[styles.topBar, ["school_admin", "teacher", "parent", "student"].includes(role) && styles.schoolAdminTopBar]}>
        <View style={styles.identity}>
          {schoolLogoUrl && !logoLoadFailed ? (
            <Image source={{ uri: schoolLogoUrl }} style={styles.schoolLogo} resizeMode="contain" onError={() => setLogoLoadFailed(true)} />
          ) : (
            <View style={[styles.logoFallback, { backgroundColor: `${brandColor}18` }]}><Text style={[styles.logoFallbackText, { color: brandColor }]}>{(schoolBranding?.schoolName || "S").slice(0, 1).toUpperCase()}</Text></View>
          )}
          <View style={styles.identityText}>
            <Text numberOfLines={2} style={styles.schoolName}>{schoolBranding?.schoolName || "School workspace"}</Text>
            <Text style={styles.eyebrow}>{humanize(role)}</Text>
            {!!(displayedSession || displayedTerm) && (
              <Text numberOfLines={1} style={styles.periodText}>{[displayedSession, displayedTerm].filter(Boolean).join(" · ")}</Text>
            )}
            {role === "student" && !!schoolBranding?.principalName?.trim() && (
              <Text numberOfLines={1} style={styles.principalText}>Principal: {schoolBranding.principalName.trim()}</Text>
            )}
          </View>
        </View>
        <View style={styles.headerActions}>
          <Pressable onPress={() => router.push("./notifications" as never)} style={styles.headerIconButton} accessibilityLabel="Alerts"><Text style={styles.headerIconText}>♢</Text></Pressable>
          <Pressable onPress={() => router.push("/account-security" as never)} style={styles.headerIconButton} accessibilityLabel="Security"><Text style={styles.headerIconText}>⌑</Text></Pressable>
          <Pressable onPress={() => void signOut()} style={styles.headerSignOut} accessibilityRole="button" accessibilityLabel="Sign out"><Text style={styles.signOutText}>Sign out</Text></Pressable>
        </View>
      </View>
      {role === "student" && !!brandingError && (
        <View style={styles.brandingNotice} accessibilityRole="alert">
          <Text style={styles.brandingNoticeText}>{brandingError}</Text>
        </View>
      )}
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

      <View style={[styles.hero, role === "student" && styles.studentHero]}>
        {role === "student" ? (
          <View style={styles.studentHeroIdentity}>
            {schoolLogoUrl && !logoLoadFailed ? (
              <Image source={{ uri: schoolLogoUrl }} style={styles.studentHeroLogo} resizeMode="contain" onError={() => setLogoLoadFailed(true)} />
            ) : (
              <View style={[styles.studentHeroLogo, styles.studentHeroLogoFallback, { backgroundColor: `${brandColor}18` }]}>
                <Text style={[styles.logoFallbackText, { color: brandColor }]}>{(schoolBranding?.schoolName || "S").slice(0, 1).toUpperCase()}</Text>
              </View>
            )}
            <View style={styles.studentHeroCopy}>
              <Text numberOfLines={1} style={[styles.studentHeroSchool, { color: brandColor }]}>{schoolBranding?.schoolName || "Your School"}</Text>
              <Text style={styles.studentHeroTitle}>Welcome, {firstName}!</Text>
              <Text style={styles.studentHeroDescription}>Your academic dashboard</Text>
            </View>
          </View>
        ) : (
          <>
            <Text style={styles.greeting}>Hello, {firstName}</Text>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.description}>{roleDescriptions[role]}</Text>
          </>
        )}
        {(offline || isOfflineSession) && (
          <View style={styles.offlinePill}><Text style={styles.offlineText}>Offline · showing saved information</Text></View>
        )}
      </View>
      {showStudentPlanReminder && studentPlan && (
        <View style={styles.studentPlanReminder}>
          <View style={styles.studentPlanReminderTop}>
            <Text style={styles.studentPlanReminderIcon}>♙</Text>
            <View style={styles.studentPlanReminderCopy}>
              <Text style={styles.studentPlanReminderTitle}>{studentPlan.studentCount.toLocaleString("en-NG")} active students.</Text>
              <Text style={styles.studentPlanReminderText}>
                Your {planLabel(studentPlan.currentPlan)} plan{studentPlan.planLimit ? ` supports up to ${studentPlan.planLimit.toLocaleString("en-NG")}` : " has a lower student capacity"}. Upgrade to {planLabel(studentPlan.requiredPlan || "growth")} to match your enrolment.
              </Text>
            </View>
          </View>
          <Pressable onPress={() => router.push("./billing" as never)} style={styles.studentPlanReminderButton} accessibilityRole="button">
            <Text style={styles.studentPlanReminderButtonText}>Review plan ›</Text>
          </Pressable>
        </View>
      )}
      {showBillingReminder && (
        <View style={[styles.billingReminder, billingExpired && styles.billingReminderExpired]} accessibilityRole="summary">
          <View style={styles.billingReminderTop}>
            <Text style={[styles.billingReminderIcon, billingExpired && styles.billingReminderIconExpired]}>{billingExpired ? "!" : "⏳"}</Text>
            <View style={styles.billingReminderCopy}>
              <Text style={[styles.billingReminderTitle, billingExpired && styles.billingReminderTitleExpired]}>{billingReminderHeading}</Text>
              <Text style={[styles.billingReminderText, billingExpired && styles.billingReminderTextExpired]}>{billingReminderMessage}</Text>
              {formattedBillingExpiry && <Text style={[styles.billingReminderDate, billingExpired && styles.billingReminderTextExpired]}>{billingExpired ? "Trial ended" : "Expiry date"}: {formattedBillingExpiry}</Text>}
              {!billingExpired && billingDaysLeft !== null && billingDaysLeft !== undefined && <Text style={styles.billingReminderDays}>{billingDaysLeft} day{billingDaysLeft === 1 ? "" : "s"} remaining</Text>}
            </View>
          </View>
          <Pressable onPress={() => router.push("./billing" as never)} style={[styles.billingReminderButton, billingExpired && styles.billingReminderButtonExpired]} accessibilityRole="button">
            <Text style={styles.billingReminderButtonText}>{billingExpired ? "Upgrade your plan" : "Upgrade subscription"}</Text>
          </Pressable>
        </View>
      )}
      {role === "parent" && (
        <Pressable
          onPress={() => router.push("./payments" as never)}
          style={styles.parentPaymentCta}
          accessibilityRole="button"
          accessibilityLabel="Pay school fees and invoices"
        >
          <View style={styles.parentPaymentCopy}>
            <Text style={styles.parentPaymentTitle}>Pay school fees</Text>
            <Text style={styles.parentPaymentDescription}>Select your child, review outstanding invoices and complete payment securely.</Text>
          </View>
          <Text style={styles.parentPaymentArrow}>Pay now ›</Text>
        </Pressable>
      )}

      {isSchoolAdmin && (
        <View style={styles.periodPanel}>
          <View style={styles.periodHeading}>
            <View>
              <Text style={styles.periodTitle}>Academic period</Text>
              <Text style={styles.periodHint}>Choose the session and term to view its dashboard figures</Text>
            </View>
            {periodsLoading && <ActivityIndicator size="small" color={brandColor} />}
          </View>
          <Text style={styles.periodLabel}>SESSION</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.periodChoices}>
            {sessions.map((session) => (
              <Pressable key={session._id} disabled={periodsLoading} onPress={() => { setSelectedTermId(""); setTerms([]); setSelectedSessionId(session._id); }} style={[styles.periodChip, selectedSessionId === session._id && { backgroundColor: brandColor, borderColor: brandColor }]}>
                <Text style={[styles.periodChipText, selectedSessionId === session._id && styles.periodChipTextActive]}>{session.name}{session.isCurrent ? " · Current" : ""}</Text>
              </Pressable>
            ))}
            {!sessions.length && !periodsLoading && <Text style={styles.periodEmpty}>No academic sessions found</Text>}
          </ScrollView>
          <Text style={styles.periodLabel}>TERM</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.periodChoices}>
            {terms.map((term) => (
              <Pressable key={term._id} disabled={periodsLoading} onPress={() => setSelectedTermId(term._id)} style={[styles.periodChip, selectedTermId === term._id && { backgroundColor: brandColor, borderColor: brandColor }]}>
                <Text style={[styles.periodChipText, selectedTermId === term._id && styles.periodChipTextActive]}>{term.name}{term.isCurrent ? " · Current" : ""}</Text>
              </Pressable>
            ))}
            {!!selectedSessionId && !terms.length && !periodsLoading && <Text style={styles.periodEmpty}>No terms in this session</Text>}
          </ScrollView>
        </View>
      )}
      {(role === "school_admin" || role === "teacher") && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Data & report tools</Text>
          <View style={styles.featuredTools}>
            {role === "school_admin" && (
              <>
                <Pressable onPress={() => router.push("./import-students" as never)} style={styles.featuredTool} accessibilityRole="button" accessibilityLabel="Open smart student data import">
                  <View style={styles.featuredToolIcon}><Text style={styles.featuredToolIconText}>⇧</Text></View>
                  <View style={styles.featuredToolCopy}>
                    <Text style={styles.featuredToolTitle}>Smart data import</Text>
                    <Text style={styles.featuredToolDescription}>Upload a spreadsheet, review detected records, fix validation issues and confirm the import.</Text>
                  </View>
                  <Text style={styles.featuredToolArrow}>›</Text>
                </Pressable>
                <Pressable onPress={() => router.push("./enroll-student" as never)} style={styles.featuredTool}>
                  <View style={styles.featuredToolIcon}><Text style={styles.featuredToolIconText}>＋</Text></View>
                  <View style={styles.featuredToolCopy}>
                    <Text style={styles.featuredToolTitle}>Enroll a student</Text>
                    <Text style={styles.featuredToolDescription}>Register a student and add them to the correct class.</Text>
                  </View>
                  <Text style={styles.featuredToolArrow}>›</Text>
                </Pressable>
                <Pressable onPress={() => router.push("./fee-management" as never)} style={styles.featuredTool}>
                  <View style={styles.featuredToolIcon}><Text style={styles.featuredToolIconText}>₦</Text></View>
                  <View style={styles.featuredToolCopy}>
                    <Text style={styles.featuredToolTitle}>Manage fees & invoices</Text>
                    <Text style={styles.featuredToolDescription}>Set fee plans, review balances and follow up pending payments.</Text>
                  </View>
                  <Text style={styles.featuredToolArrow}>›</Text>
                </Pressable>
              </>
            )}
            <Pressable onPress={() => router.push("./report-cards" as never)} style={styles.featuredTool} accessibilityRole="button" accessibilityLabel="Open report card generation">
              <View style={styles.featuredToolIcon}><Text style={styles.featuredToolIconText}>▤</Text></View>
              <View style={styles.featuredToolCopy}>
                <Text style={styles.featuredToolTitle}>Generate report cards</Text>
                <Text style={styles.featuredToolDescription}>Choose a class and academic period, generate reports, review progress and share PDFs.</Text>
              </View>
              <Text style={styles.featuredToolArrow}>›</Text>
            </Pressable>
            {role === "school_admin" && (
              <Pressable onPress={() => router.push("./announcements" as never)} style={styles.featuredTool}>
                <View style={styles.featuredToolIcon}><Text style={styles.featuredToolIconText}>✎</Text></View>
                <View style={styles.featuredToolCopy}>
                  <Text style={styles.featuredToolTitle}>Publish a notice</Text>
                  <Text style={styles.featuredToolDescription}>Share an announcement with parents, students and staff.</Text>
                </View>
                <Text style={styles.featuredToolArrow}>›</Text>
              </Pressable>
            )}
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
          {isSchoolAdmin && data && (
            <View style={styles.section}>
              <View style={styles.financeHeading}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionTitle}>Finance snapshot</Text>
                  <Text style={styles.financeHint}>A quick view of collections and invoices for the selected academic period.</Text>
                </View>
                <Pressable onPress={() => router.push("./finance" as never)} style={[styles.financeLink, { borderColor: brandColor }]}>
                  <Text style={[styles.financeLinkText, { color: brandColor }]}>Open finance</Text>
                </Pressable>
              </View>
              <View style={styles.financeGrid}>
                {[
                  ["Collected revenue", formatMoney(dashboardStats.revenue), "Successful payments"],
                  ["Expected revenue", formatMoney(dashboardStats.expected), "Generated invoices"],
                  ["Outstanding fees", formatMoney(dashboardStats.outstanding), "Balances still due"],
                  ["Paid invoices", displayValue(dashboardStats.invoicesPaid) ?? "0", `${displayValue(dashboardStats.invoicesTotal) ?? "0"} total invoices`],
                  ["Pending invoices", displayValue(dashboardStats.invoicesPending) ?? "0", "Awaiting payment"],
                  ["Payments received", displayValue(dashboardStats.paymentsTotal) ?? "0", "Recorded transactions"],
                ].map(([label, value, hint]) => (
                  <View key={label} style={styles.financeCard}>
                    <Text style={styles.financeLabel}>{label}</Text>
                    <Text numberOfLines={1} adjustsFontSizeToFit style={styles.financeValue}>{value}</Text>
                    <Text style={styles.financeHint}>{hint}</Text>
                  </View>
                ))}
              </View>
              <View style={styles.financeActions}>
                <Pressable onPress={() => router.push("./fee-management" as never)} style={styles.financeAction}><Text style={styles.financeActionText}>Fee plans</Text></Pressable>
                <Pressable onPress={() => router.push("./finance" as never)} style={styles.financeAction}><Text style={styles.financeActionText}>Payments & balances</Text></Pressable>
              </View>
            </View>
          )}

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
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 40 },
  topBar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", minHeight: 76, gap: 10, paddingTop: 6 },
  schoolAdminTopBar: { paddingHorizontal: 2, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#E1EAF1", marginBottom: 8 },
  identity: { flexDirection: "row", alignItems: "center", flex: 1, minWidth: 0, gap: 11 },
  schoolLogo: { width: 58, height: 58, borderRadius: 15, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0" },
  logoFallback: { width: 58, height: 58, borderRadius: 15, backgroundColor: "#DCEFF7", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#D6E7F0" },
  logoFallbackText: { color: "#0B6E99", fontSize: 22, fontWeight: "900" },
  identityText: { flex: 1, minWidth: 0 },
  schoolName: { color: "#102A43", fontSize: 16, fontWeight: "900", letterSpacing: -0.2, lineHeight: 20 },
  periodText: { color: "#64748B", fontSize: 10, fontWeight: "600", marginTop: 3 },
  principalText: { color: "#0B6E99", fontSize: 11, fontWeight: "700", marginTop: 3 },
  headerActions: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8, marginLeft: "auto", flexShrink: 0 },
  headerIconButton: { width: 34, height: 34, borderRadius: 11, backgroundColor: "#EAF3F8", alignItems: "center", justifyContent: "center" },
  headerIconText: { color: "#0B6E99", fontSize: 19, fontWeight: "800" },
  headerSignOut: { backgroundColor: "#F0F5F8", paddingHorizontal: 14, paddingVertical: 11, minWidth: 84, minHeight: 42, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  eyebrow: { color: "#64748B", fontSize: 11, fontWeight: "700", marginTop: 3, textTransform: "uppercase" },
  brandingNotice: { backgroundColor: "#FFF7ED", borderColor: "#FDBA74", borderWidth: 1, borderRadius: 12, padding: 10, marginTop: 10 },
  brandingNoticeText: { color: "#9A3412", fontSize: 12, fontWeight: "600" },
  actionBar: { display: "none", flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 8, marginTop: 10, marginBottom: 4 },
  actionButton: { backgroundColor: "#E5F2F8", paddingHorizontal: 13, paddingVertical: 9, borderRadius: 10 },
  actionText: { color: "#075985", fontSize: 12, fontWeight: "800" },
  signOut: { backgroundColor: "#E8F1F7", paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10 },
  signOutText: { color: "#0B6E99", fontSize: 12, fontWeight: "800" },
  hero: { backgroundColor: "#0B6E99", borderRadius: 20, padding: 22, marginTop: 17 },
  studentHero: { backgroundColor: "#101B31", borderWidth: 1, borderColor: "#D6A21E", padding: 18 },
  studentHeroIdentity: { flexDirection: "row", alignItems: "center", gap: 13 },
  studentHeroLogo: { width: 68, height: 68, borderRadius: 17, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0" },
  studentHeroLogoFallback: { alignItems: "center", justifyContent: "center" },
  studentHeroCopy: { flex: 1, minWidth: 0 },
  studentHeroSchool: { fontSize: 14, fontWeight: "800", marginBottom: 5 },
  studentHeroTitle: { color: "#FFFFFF", fontSize: 21, fontWeight: "900", lineHeight: 27 },
  studentHeroDescription: { color: "#CBD5E1", fontSize: 13, marginTop: 5 },
  studentPlanReminder: { backgroundColor: "#FFFBEB", borderColor: "#FCD34D", borderWidth: 1, borderRadius: 15, padding: 13, marginTop: 13, gap: 10 },
  studentPlanReminderTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  studentPlanReminderIcon: { color: "#92400E", backgroundColor: "#FEF3C7", width: 30, height: 30, borderRadius: 9, textAlign: "center", textAlignVertical: "center", fontSize: 18, fontWeight: "900", overflow: "hidden" },
  studentPlanReminderCopy: { flex: 1, minWidth: 0 },
  studentPlanReminderTitle: { color: "#78350F", fontSize: 12, fontWeight: "900" },
  studentPlanReminderText: { color: "#78350F", fontSize: 11, lineHeight: 16, marginTop: 3 },
  studentPlanReminderButton: { alignSelf: "flex-start", borderColor: "#D97706", borderWidth: 1, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 7 },
  studentPlanReminderButtonText: { color: "#92400E", fontSize: 11, fontWeight: "900" },
  billingReminder: { backgroundColor: "#FFFBEB", borderColor: "#FCD34D", borderWidth: 1, borderRadius: 15, padding: 13, marginTop: 13, gap: 11 },
  billingReminderExpired: { backgroundColor: "#FEF2F2", borderColor: "#FCA5A5" },
  billingReminderTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  billingReminderIcon: { color: "#92400E", backgroundColor: "#FEF3C7", width: 30, height: 30, borderRadius: 9, textAlign: "center", textAlignVertical: "center", fontSize: 18, fontWeight: "900", overflow: "hidden" },
  billingReminderIconExpired: { color: "#991B1B", backgroundColor: "#FEE2E2" },
  billingReminderCopy: { flex: 1, minWidth: 0 },
  billingReminderTitle: { color: "#78350F", fontSize: 13, fontWeight: "900" },
  billingReminderTitleExpired: { color: "#7F1D1D" },
  billingReminderText: { color: "#78350F", fontSize: 11, lineHeight: 16, marginTop: 3 },
  billingReminderTextExpired: { color: "#7F1D1D" },
  billingReminderDate: { color: "#78350F", fontSize: 10, fontWeight: "800", marginTop: 5 },
  billingReminderDays: { color: "#92400E", fontSize: 10, marginTop: 3 },
  billingReminderButton: { alignSelf: "flex-start", backgroundColor: "#A16207", borderRadius: 9, paddingHorizontal: 12, paddingVertical: 8 },
  billingReminderButtonExpired: { backgroundColor: "#B91C1C" },
  billingReminderButtonText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  parentPaymentCta: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#E4F4FB", borderWidth: 1, borderColor: "#8CCCE4", borderRadius: 16, padding: 16, marginTop: 14, minHeight: 88 },
  parentPaymentCopy: { flex: 1, minWidth: 0 },
  parentPaymentTitle: { color: "#075985", fontSize: 16, fontWeight: "900" },
  parentPaymentDescription: { color: "#36546A", fontSize: 11, lineHeight: 16, marginTop: 5 },
  parentPaymentArrow: { color: "#FFFFFF", backgroundColor: "#0B6E99", borderRadius: 10, overflow: "hidden", paddingHorizontal: 12, paddingVertical: 10, fontSize: 12, fontWeight: "900" },
  greeting: { color: "#CBEAF6", fontSize: 13, fontWeight: "700" },
  title: { color: "#FFFFFF", fontSize: 25, fontWeight: "900", marginTop: 7 },
  description: { color: "#E0F2F8", fontSize: 13, lineHeight: 20, marginTop: 8 },
  offlinePill: { alignSelf: "flex-start", backgroundColor: "#FFF2D8", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20, marginTop: 13 },
  offlineText: { color: "#8A4B08", fontSize: 11, fontWeight: "800" },
  periodPanel: { marginTop: 17, padding: 15, backgroundColor: "#FFFFFF", borderRadius: 17, borderWidth: 1, borderColor: "#DCE6EE" },
  periodHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14 },
  periodTitle: { color: "#142B3A", fontSize: 15, fontWeight: "900" },
  periodHint: { color: "#64748B", fontSize: 11, lineHeight: 16, marginTop: 3, maxWidth: 270 },
  periodLabel: { color: "#64748B", fontSize: 10, fontWeight: "900", letterSpacing: 0.8, marginTop: 4, marginBottom: 8 },
  periodChoices: { gap: 8, paddingBottom: 9 },
  periodChip: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 20, borderWidth: 1, borderColor: "#DCE6EE", backgroundColor: "#F7FAFC" },
  periodChipText: { color: "#36546A", fontSize: 11, fontWeight: "800" },
  periodChipTextActive: { color: "#FFFFFF" },
  periodEmpty: { color: "#94A3B8", fontSize: 11, paddingVertical: 8 },
  section: { marginTop: 25 },
  sectionTitle: { color: "#142B3A", fontSize: 17, fontWeight: "900", marginBottom: 12 },
  featuredTools: { gap: 10 },
  financeHeading: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 },
  financeGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  financeCard: { width: "48%", flexGrow: 1, minHeight: 112, backgroundColor: "#FFFFFF", borderRadius: 16, padding: 14, borderWidth: 1, borderColor: "#DCE6EE", shadowColor: "#183B56", shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  financeLabel: { color: "#526B7C", fontSize: 11, fontWeight: "800" },
  financeValue: { color: "#102A43", fontSize: 19, fontWeight: "900", marginTop: 10 },
  financeHint: { color: "#718596", fontSize: 10, lineHeight: 15, marginTop: 5 },
  financeLink: { borderWidth: 1, borderRadius: 11, paddingHorizontal: 11, paddingVertical: 8, backgroundColor: "#FFFFFF" },
  financeLinkText: { fontSize: 11, fontWeight: "900" },
  financeActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  financeAction: { backgroundColor: "#EAF4F9", paddingHorizontal: 13, paddingVertical: 10, borderRadius: 11 },
  financeActionText: { color: "#075985", fontSize: 11, fontWeight: "900" },
  featuredTool: { flexDirection: "row", alignItems: "center", gap: 13, minHeight: 86, backgroundColor: "#E8F5FB", borderWidth: 1, borderColor: "#B9DCEB", borderRadius: 16, padding: 14 },
  featuredToolIcon: { width: 44, height: 44, borderRadius: 13, backgroundColor: "#D2ECF7", alignItems: "center", justifyContent: "center" },
  featuredToolIconText: { color: "#075985", fontSize: 25, fontWeight: "900" },
  featuredToolCopy: { flex: 1, minWidth: 0 },
  featuredToolTitle: { color: "#075985", fontSize: 14, fontWeight: "900" },
  featuredToolDescription: { color: "#36546A", fontSize: 11, lineHeight: 16, marginTop: 4 },
  featuredToolArrow: { color: "#075985", fontSize: 26, fontWeight: "700" },
  shortcuts: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 10 },
  shortcut: { width: "48%", minHeight: 62, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DCE6EE", borderRadius: 15, paddingHorizontal: 14, paddingVertical: 12, justifyContent: "center", shadowColor: "#183B56", shadowOpacity: 0.035, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  shortcutText: { color: "#075985", fontSize: 12, lineHeight: 17, fontWeight: "800" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  statCard: { width: "48%", flexGrow: 1, minHeight: 106, backgroundColor: "#FFFFFF", borderRadius: 17, padding: 16, borderWidth: 1, borderColor: "#DCE6EE", shadowColor: "#183B56", shadowOpacity: 0.055, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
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
