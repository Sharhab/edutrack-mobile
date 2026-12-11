import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Network from "expo-network";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";
import { offlineRepository, type OutboxItem } from "@/database/offlineRepository";
import { syncPendingAttendanceOperations } from "@/services/offlineSync";

type AcademicItem = { _id: string; name: string; isCurrent?: boolean; sessionId?: string };
type OptionItem = { value: string; label: string; name?: string; isCurrent?: boolean; sessionId?: string | { _id: string } };
type ClassItem = { _id: string; name: string };
type StudentItem = {
  _id: string;
  fullName: string;
  admissionNumber: string;
};
type AttendanceStatus = "present" | "absent" | "late";

function isValidAttendanceDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function toDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function parseDateKey(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function getCalendarDays(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  return [...Array(offset).fill(null), ...Array.from({ length: count }, (_, index) => index + 1)];
}

function getLocalDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

type TeacherContext = {
  classes: ClassItem[];
  sessions: AcademicItem[];
  terms: AcademicItem[];
  session?: AcademicItem | null;
  term?: AcademicItem | null;
};

export function TeacherAttendanceScreen() {
  const { user } = useAuth();
  const [context, setContext] = useState<TeacherContext | null>(null);
  const [classId, setClassId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [termId, setTermId] = useState("");
  const [attendanceDate, setAttendanceDate] = useState(getLocalDate());
  const [calendarMonth, setCalendarMonth] = useState(() => { const today = new Date(); return new Date(today.getFullYear(), today.getMonth(), 1); });
  const [existingRecords, setExistingRecords] = useState(false);
  const [attendanceLoaded, setAttendanceLoaded] = useState(false);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [statuses, setStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const [syncItems, setSyncItems] = useState<OutboxItem[]>([]);
  const rosterRequestId = useRef(0);

  // Invalidate in-flight roster requests whenever the academic period or date changes.
  useEffect(() => {
    rosterRequestId.current += 1;
  }, [sessionId, termId, attendanceDate]);

  useEffect(() => () => {
    rosterRequestId.current += 1;
  }, []);

  const partition = useMemo(() => ({
    accountId: user?.id ?? "",
    schoolId: user?.schoolId,
  }), [user?.id, user?.schoolId]);

  const loadContext = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const sessionOptions = await apiRequest<OptionItem[]>("/options/sessions", { token });
      const activeSession = sessionOptions.find((item) => item.isCurrent) ?? sessionOptions[0];
      const selectedSessionId = activeSession?.value ?? "";
      const [overview, termOptions] = await Promise.all([
        apiRequest<{ classes: Array<{ classId: string; name: string }> }>(
          `/form-master-portal/overview${selectedSessionId ? `?sessionId=${encodeURIComponent(selectedSessionId)}` : ""}`,
          { token },
        ),
        selectedSessionId
          ? apiRequest<OptionItem[]>(`/options/terms`, { token })
          : Promise.resolve([] as OptionItem[]),
      ]);
      const sessions: AcademicItem[] = (Array.isArray(sessionOptions) ? sessionOptions : [])
        .filter((item): item is OptionItem => Boolean(item && typeof item.value === "string" && item.value.trim() && typeof item.label === "string"))
        .map((item) => ({ _id: item.value, name: item.label, isCurrent: item.isCurrent }));
      const terms: AcademicItem[] = (Array.isArray(termOptions) ? termOptions : [])
        .filter((item): item is OptionItem => Boolean(item && typeof item.value === "string" && item.value.trim() && typeof (item.name ?? item.label) === "string"))
        .map((item) => ({
          _id: item.value,
          name: item.name || item.label,
          isCurrent: item.isCurrent,
          sessionId: typeof item.sessionId === "string" ? item.sessionId : item.sessionId?._id,
        }));
      const result: TeacherContext = {
        classes: (overview.classes ?? []).map((item) => ({ _id: item.classId, name: item.name })),
        sessions, terms,
        session: sessions.find((item) => item._id === selectedSessionId) ?? null,
        term: terms.find((item) => item.isCurrent && (!item.sessionId || item.sessionId === selectedSessionId))
          ?? terms.find((item) => !item.sessionId || item.sessionId === selectedSessionId)
          ?? null,
      };
      setContext(result);
      setSessionId(selectedSessionId);
      setTermId(result.term?._id ?? "");
      await offlineRepository.putCache(partition, "teacher-attendance", "context", result, 30 * 60 * 1000);
      setOffline(false);
    } catch (caught) {
      const cached = await offlineRepository.getCache<TeacherContext>(
        partition, "teacher-attendance", "context", { allowStale: true }
      ).catch(() => null);
      if (cached) {
        setContext(cached.value);
        const activeSession = cached.value.session ?? cached.value.sessions?.find((item) => item.isCurrent) ?? cached.value.sessions?.[0];
        const activeTerm = cached.value.term ?? cached.value.terms?.find((item) =>
          !activeSession || String(item.sessionId) === String(activeSession._id)
        ) ?? cached.value.terms?.[0];
        setSessionId(activeSession?._id ?? "");
        setTermId(activeTerm?._id ?? "");
        setOffline(true);
      } else {
        setError(caught instanceof Error ? caught.message : "Unable to load your Form Master assignments.");
      }
    } finally {
      setLoading(false);
    }
  }, [user?.id, partition]);

  useEffect(() => { void loadContext(); }, [loadContext]);

  const loadStudents = useCallback(async (selectedClassId: string, selectedDate = attendanceDate) => {
    if (!selectedClassId || !sessionId || !user?.id) return;
    const requestId = ++rosterRequestId.current;
    setClassId(selectedClassId);
    setStudents([]);
    setStatuses({});
    setExistingRecords(false);
    setAttendanceLoaded(false);
    setMessage("");
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [result, attendanceResult] = await Promise.all([
        apiRequest<{ students: StudentItem[] }>(
          `/form-master-portal/classes/${encodeURIComponent(selectedClassId)}/students?sessionId=${encodeURIComponent(sessionId)}`,
          { token },
        ),
        apiRequest<{ records: Array<{ studentId: string; status: AttendanceStatus }> }>(
          `/attendance?classId=${encodeURIComponent(selectedClassId)}&date=${encodeURIComponent(selectedDate)}&sessionId=${encodeURIComponent(sessionId)}&termId=${encodeURIComponent(termId)}`,
          { token },
        ),
      ]);
      if (requestId !== rosterRequestId.current) return;
      const roster = result.students ?? [];
      const saved = attendanceResult.records ?? [];
      const savedByStudent = new Map(saved.map((record) => [String(record.studentId), record.status]));
      setStudents(roster);
      setStatuses(Object.fromEntries(roster.map((student) => [student._id, savedByStudent.get(student._id) ?? "present"])));
      setExistingRecords(saved.length > 0);
      setAttendanceLoaded(true);
      await offlineRepository.putCache(partition, "teacher-class-students", selectedClassId, roster, 30 * 60 * 1000);
      setOffline(false);
    } catch (caught) {
      if (requestId !== rosterRequestId.current) return;
      const cached = await offlineRepository.getCache<StudentItem[]>(
        partition, "teacher-class-students", selectedClassId, { allowStale: true }
      ).catch(() => null);
      if (requestId !== rosterRequestId.current) return;
      if (cached) {
        setStudents(cached.value);
        setStatuses(Object.fromEntries(cached.value.map((student) => [student._id, "present"])));
        setExistingRecords(false);
        setAttendanceLoaded(false);
        setOffline(true);
      } else {
        setError(caught instanceof Error ? caught.message : "Unable to load the assigned Form Master class roster.");
      }
    }
  }, [sessionId, termId, attendanceDate, user?.id, partition]);

  const loadSyncItems = useCallback(async () => {
    if (!user?.id) return;
    try {
      const items = await offlineRepository.listPendingOperations(partition);
      setSyncItems(items);
    } catch {
      // Offline queue inspection must not block attendance entry.
    }
  }, [user?.id, partition]);

  useEffect(() => { void loadSyncItems(); }, [loadSyncItems]);

  function discardDraft(item: OutboxItem) {
    Alert.alert(
      "Discard local attendance draft?",
      "This permanently removes the unsynchronized draft from this device. It will not change attendance on the school server.",
      [
        { text: "Keep draft", style: "cancel" },
        { text: "Discard", style: "destructive", onPress: () => { void (async () => {
          const discarded = await offlineRepository.discardOperation(partition, item.operationId);
          if (discarded) {
            setMessage("Local draft discarded.");
            await loadSyncItems();
          }
        })(); } },
      ],
    );
  }

  function cycleStatus(studentId: string) {
    const sequence: AttendanceStatus[] = ["present", "absent", "late"];
    setStatuses((current) => {
      const index = sequence.indexOf(current[studentId] ?? "present");
      return { ...current, [studentId]: sequence[(index + 1) % sequence.length] };
    });
  }

  async function syncDrafts() {
    setSyncing(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const summary = await syncPendingAttendanceOperations(token, partition);
      await loadSyncItems();
      setMessage(
        `Sync finished: ${summary.synced} submitted, ${summary.failed} failed, ${summary.conflicts} need review.`
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to synchronize offline attendance.");
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    let active = true;
    let inFlight = false;

    const syncWhenOnline = async () => {
      if (inFlight || !active || !user?.id) return;
      inFlight = true;
      try {
        const token = await sessionStorage.getToken();
        if (!token) return;
        const summary = await syncPendingAttendanceOperations(token, partition);
        await loadSyncItems();
        if (active && summary.synced > 0) {
          setMessage(`Connection restored. ${summary.synced} saved attendance draft(s) synchronized.`);
        }
        if (active && summary.conflicts > 0) {
          setError(`${summary.conflicts} attendance draft(s) need review because the server reported a conflict.`);
        }
      } catch {
        // Preserve the local outbox. The teacher can retry manually.
      } finally {
        inFlight = false;
      }
    };

    void Network.getNetworkStateAsync().then((state) => {
      if (state.isConnected && state.isInternetReachable !== false) void syncWhenOnline();
    }).catch(() => undefined);

    const subscription = Network.addNetworkStateListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) void syncWhenOnline();
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, [user?.id, partition, loadSyncItems]);

  async function submitRegister() {
    if (!isValidAttendanceDate(attendanceDate)) {
      setError("Enter a valid attendance date in YYYY-MM-DD format.");
      return;
    }
    if (attendanceDate > getLocalDate()) {
      setError("Future attendance dates are not allowed. Choose today or an earlier date.");
      return;
    }
    if (!attendanceLoaded) {
      setError("Reload attendance while online before submitting. Existing statuses have not been verified.");
      return;
    }
    if (!classId || !sessionId || !termId || !students.length) {
      setError("Select a class and academic period, then load its students.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    const payload = {
      classId,
      sessionId,
      termId,
      date: attendanceDate,
      attendance: students.map((student) => ({
        studentId: student._id,
        status: statuses[student._id] ?? "present",
      })),
    };

    try {
      // Persist the operation and its stable ID before any network request.
      // Every retry now uses the same idempotency key through /mobile-sync.
      const operationId = await offlineRepository.enqueueAttendanceRegister(
        partition,
        "save-class-register",
        payload,
      );
      await loadSyncItems();

      const token = await sessionStorage.getToken();
      if (!token) {
        setMessage(`Attendance saved locally as draft ${operationId}. Sign in again to synchronize it.`);
        return;
      }

      const summary = await syncPendingAttendanceOperations(token, partition);
      await loadSyncItems();

      if (summary.failed > 0 || summary.conflicts > 0) {
        setOffline(true);
        setMessage(`Attendance draft ${operationId} is safely stored on this device. ${summary.failed} failed and ${summary.conflicts} need review.`);
      } else if (summary.synced > 0) {
        setOffline(false);
        setExistingRecords(true);
        setMessage("Attendance submitted and confirmed by the school server.");
        await loadStudents(classId, attendanceDate);
      } else {
        setMessage(`Attendance draft ${operationId} is saved and awaiting synchronization.`);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save attendance register.");
    } finally {
      setSaving(false);
    }
  }

  if (loading && !context) {
    return <View style={styles.center}><ActivityIndicator size="large" color="#0B6E99" /><Text style={styles.muted}>Loading teacher classes…</Text></View>;
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Class attendance</Text>
      <Text style={styles.subtitle}>Only classes assigned to you as Form Master appear here. Mark each learner present, absent or late.</Text>
      {offline && <Text style={styles.offline}>Offline · saved data may be out of date</Text>}
      <Pressable disabled={syncing} onPress={() => void syncDrafts()} style={[styles.syncButton, syncing && styles.submitDisabled]}>
        <Text style={styles.syncText}>{syncing ? "Synchronizing…" : `Sync saved attendance drafts (${syncItems.length})`}</Text>
      </Pressable>
      {syncItems.filter((item) => item.status === "conflict" || item.status === "failed").map((item) => (
        <View key={item.operationId} style={styles.syncIssue}>
          <Text style={styles.syncIssueTitle}>Attendance draft · {item.status}</Text>
          <Text style={styles.syncIssueMessage}>{item.lastError || "This draft needs attention before it can be synchronized."}</Text>
          {item.status === "conflict" && <Text style={styles.syncIssueHint}>Review the original class register and the server record before deciding whether to discard this local copy.</Text>}
          <Pressable onPress={() => discardDraft(item)} style={styles.discardButton}><Text style={styles.discardText}>Discard local draft</Text></Pressable>
        </View>
      ))}
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      <Text style={styles.label}>Attendance date</Text>
      <View style={styles.calendar}>
        <View style={styles.calendarHeader}>
          <Pressable accessibilityLabel="Previous month" onPress={() => setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))} style={styles.calendarNav}>
            <Text style={styles.calendarNavText}>‹</Text>
          </Pressable>
          <Text style={styles.calendarTitle}>{calendarMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</Text>
          <Pressable
            accessibilityLabel="Next month"
            disabled={calendarMonth >= new Date(new Date().getFullYear(), new Date().getMonth(), 1)}
            onPress={() => setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}
            style={[styles.calendarNav, calendarMonth >= new Date(new Date().getFullYear(), new Date().getMonth(), 1) && styles.calendarNavDisabled]}
          >
            <Text style={styles.calendarNavText}>›</Text>
          </Pressable>
        </View>
        <View style={styles.calendarGrid}>
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
            <Text key={day} style={styles.calendarWeekday}>{day}</Text>
          ))}
          {getCalendarDays(calendarMonth).map((day, index) => {
            const key = day ? toDateKey(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), day)) : `blank-${index}`;
            const selected = Boolean(day && key === attendanceDate);
            const today = Boolean(day && key === getLocalDate());
            return (
              <Pressable key={key} disabled={!day || key > getLocalDate()} onPress={() => {
                const nextDate = key;
                setAttendanceDate(nextDate);
                setAttendanceLoaded(false);
                setExistingRecords(false);
                setMessage("");
                setError("");
                if (classId) void loadStudents(classId, nextDate);
              }} style={[styles.calendarDay, selected && styles.calendarDaySelected, today && !selected && styles.calendarDayToday]}>
                <Text style={[styles.calendarDayText, selected && styles.calendarDayTextSelected]}>{day ?? ""}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.selectedDateRow}>
          <Text style={styles.selectedDateText}>Selected: {parseDateKey(attendanceDate).toLocaleDateString()}</Text>
          <Pressable onPress={() => {
            const today = getLocalDate();
            setCalendarMonth(new Date());
            setAttendanceDate(today);
            setAttendanceLoaded(false);
            setExistingRecords(false);
            if (classId) void loadStudents(classId, today);
          }}>
            <Text style={styles.todayLink}>Today</Text>
          </Pressable>
        </View>
      </View>
      {!!classId && <Pressable onPress={() => void loadStudents(classId)} style={styles.syncButton}><Text style={styles.syncText}>Load / reload selected date</Text></Pressable>}
      {!!classId && <Text style={styles.hint}>{existingRecords ? "Existing attendance found. Edit statuses and choose Update Attendance." : "No saved attendance found for this date. Mark the register and save it."}</Text>}

      <Text style={styles.label}>Academic session</Text>
      <View style={styles.choices}>
        {(context?.sessions ?? []).map((item) => (
          <Pressable key={item._id} onPress={() => {
            const nextTerm = context?.terms.find((term) =>
              term.isCurrent && (!term.sessionId || term.sessionId === item._id)
            ) ?? context?.terms.find((term) => !term.sessionId || term.sessionId === item._id);
            setSessionId(item._id);
            setTermId(nextTerm?._id ?? "");
            setClassId("");
            setStudents([]);
            setAttendanceLoaded(false);
            setExistingRecords(false);
            setMessage("");
            setError("");
          }}>
            <Text style={[styles.choice, sessionId === item._id && styles.choiceActive]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Term</Text>
      <View style={styles.choices}>
        {(context?.terms ?? []).filter((item): item is AcademicItem => Boolean(item && item._id && item.name))
          .filter((item) => !item.sessionId || !sessionId || String(item.sessionId) === sessionId).map((item) => (
          <Pressable key={item._id} onPress={() => { setTermId(item._id); setClassId(""); setStudents([]); setAttendanceLoaded(false); setExistingRecords(false); }}>
            <Text style={[styles.choice, termId === item._id && styles.choiceActive]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Your Form Master classes</Text>
      <View style={styles.choices}>
        {(context?.classes ?? []).map((item) => (
          <Pressable key={item._id} onPress={() => void loadStudents(item._id)}>
            <Text style={[styles.choice, classId === item._id && styles.choiceActive]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>

      {students.length > 0 && (
        <>
          <View style={styles.rosterHeader}>
            <Text style={styles.sectionTitle}>Student register ({students.length})</Text>
            <Text style={styles.hint}>Tap status to change</Text>
          </View>
          {students.map((student) => {
            const status = statuses[student._id] ?? "present";
            return (
              <Pressable key={student._id} onPress={() => cycleStatus(student._id)} style={styles.studentRow}>
                <View style={styles.studentInfo}>
                  <Text style={styles.studentName}>{student.fullName}</Text>
                  <Text style={styles.studentAdmission}>{student.admissionNumber}</Text>
                </View>
                <Text style={[styles.status, status === "present" ? styles.present : status === "absent" ? styles.absent : styles.late]}>
                  {status.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
          <Pressable disabled={saving || !attendanceLoaded} onPress={() => void submitRegister()} style={[styles.submit, (saving || !attendanceLoaded) && styles.submitDisabled]}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>{existingRecords ? "Update Attendance" : offline ? "Save attendance draft" : "Submit attendance"}</Text>}
          </Pressable>
          {offline && <Text style={styles.hint}>If the connection is unavailable, the register is kept in the secure local outbox and synchronized with an idempotency key when connectivity returns.</Text>}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB", gap: 12 },
  brand: { color: "#0B6E99", fontWeight: "900", fontSize: 17 },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 7 },
  label: { color: "#334155", fontSize: 13, fontWeight: "800", marginTop: 22, marginBottom: 9 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  calendar: { backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 14, padding: 12 },
  calendarHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  calendarNav: { width: 38, height: 38, borderRadius: 10, backgroundColor: "#E0F2FE", alignItems: "center", justifyContent: "center" },
  calendarNavDisabled: { opacity: 0.35 },
  calendarNavText: { color: "#075985", fontSize: 26, lineHeight: 30, fontWeight: "800" },
  calendarTitle: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  calendarGrid: { flexDirection: "row", flexWrap: "wrap" },
  calendarWeekday: { width: "14.2857%", textAlign: "center", color: "#64748B", fontSize: 10, fontWeight: "800", paddingVertical: 8 },
  calendarDay: { width: "14.2857%", aspectRatio: 1, alignItems: "center", justifyContent: "center", borderRadius: 9 },
  calendarDaySelected: { backgroundColor: "#0B6E99" },
  calendarDayToday: { borderWidth: 1, borderColor: "#0B6E99" },
  calendarDayText: { color: "#334155", fontSize: 12, fontWeight: "700" },
  calendarDayTextSelected: { color: "#FFFFFF" },
  selectedDateRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 8 },
  selectedDateText: { color: "#475569", fontSize: 11, fontWeight: "700" },
  todayLink: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  choice: { overflow: "hidden", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: "#475569", fontSize: 12, fontWeight: "700" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  rosterHeader: { marginTop: 26, marginBottom: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { color: "#142B3A", fontSize: 16, fontWeight: "900" },
  hint: { color: "#94A3B8", fontSize: 11, lineHeight: 17, marginTop: 8 },
  studentRow: { backgroundColor: "#FFFFFF", borderRadius: 12, borderWidth: 1, borderColor: "#E2EAF0", padding: 14, marginBottom: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  studentInfo: { flex: 1 },
  studentName: { color: "#1E293B", fontSize: 13, fontWeight: "800" },
  studentAdmission: { color: "#94A3B8", fontSize: 11, marginTop: 4 },
  status: { overflow: "hidden", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, fontSize: 10, fontWeight: "900" },
  present: { color: "#166534", backgroundColor: "#DCFCE7" },
  absent: { color: "#991B1B", backgroundColor: "#FEE2E2" },
  late: { color: "#92400E", backgroundColor: "#FEF3C7" },
  syncButton: { alignSelf: "flex-start", borderWidth: 1, borderColor: "#0B6E99", borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9, marginTop: 14 },
  syncIssue: { backgroundColor: "#FFF7E6", borderWidth: 1, borderColor: "#F4D49A", borderRadius: 10, padding: 12, marginTop: 9 },
  syncIssueTitle: { color: "#92400E", fontSize: 11, fontWeight: "900", textTransform: "capitalize" },
  syncIssueMessage: { color: "#854D0E", fontSize: 11, lineHeight: 16, marginTop: 5 },
  syncIssueHint: { color: "#92400E", fontSize: 10, lineHeight: 15, marginTop: 5 },
  discardButton: { alignSelf: "flex-start", paddingVertical: 7, marginTop: 4 },
  discardText: { color: "#B91C1C", fontSize: 10, fontWeight: "900" },
  syncText: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  submit: { backgroundColor: "#0B6E99", padding: 16, alignItems: "center", borderRadius: 12, marginTop: 16 },
  submitDisabled: { opacity: 0.55 },
  submitText: { color: "#FFFFFF", fontSize: 14, fontWeight: "900" },
  muted: { color: "#64748B", fontSize: 13 },
  offline: { color: "#8A4B08", backgroundColor: "#FFF2D8", padding: 10, borderRadius: 9, marginTop: 14, fontSize: 12 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", padding: 10, borderRadius: 9, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", padding: 10, borderRadius: 9, marginTop: 14, fontSize: 12 },
});
