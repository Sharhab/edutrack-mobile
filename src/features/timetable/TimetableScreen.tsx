import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ApiError, apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";
import { offlineRepository } from "@/database/offlineRepository";

type Item = { _id: string; name: string; isCurrent?: boolean; sessionId?: string | { _id?: string } };
type Child = { _id: string; firstName?: string; middleName?: string; lastName?: string; admissionNumber?: string; classId?: { name?: string } };
type TimetableEntry = {
  _id: string;
  day: string;
  startTime?: string;
  endTime?: string;
  periodName?: string;
  subjectId?: { name?: string; code?: string };
  classId?: { name?: string };
  teacherId?: { firstName?: string; lastName?: string };
};

type Props = { role: "teacher" | "parent" | "student" };

export function TimetableScreen({ role }: Props) {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<Item[]>([]);
  const [terms, setTerms] = useState<Item[]>([]);
  const [children, setChildren] = useState<Child[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [termId, setTermId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  const [timetableLoading, setTimetableLoading] = useState(false);
  const timetableRequestId = useRef(0);

  const partition = useMemo(() => ({
    accountId: user?.id ?? "",
    schoolId: user?.schoolId,
  }), [user?.id, user?.schoolId]);

  const loadOptions = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");

      if (role === "student") {
        const context = await apiRequest<{ session?: Item | null; term?: Item | null; sessions?: Item[]; terms?: Item[] }>(
          "/student-portal/academic-context",
          { token },
        );
        const studentSessions = context.sessions?.length ? context.sessions : context.session ? [context.session] : [];
        const studentTerms = context.terms?.length ? context.terms : context.term ? [context.term] : [];
        setSessions(studentSessions);
        setTerms(studentTerms);
        setSessionId(context.session?._id ?? "");
        setTermId(context.term?._id ?? "");
        await offlineRepository.putCache(partition, "timetable-options", role, {
          sessions: studentSessions, terms: studentTerms,
        }, 30 * 60 * 1000);
      } else if (role === "teacher") {
        const context = await apiRequest<{
          sessions: Item[];
          terms: Item[];
          session?: Item | null;
          term?: Item | null;
        }>("/results/teacher/results/context", { token });
        setSessions(context.sessions ?? []);
        setTerms(context.terms ?? []);
        const session = context.session ?? context.sessions?.find((item) => item.isCurrent) ?? context.sessions?.[0];
        const term = context.term ?? context.terms?.find((item) => {
          const id = typeof item.sessionId === "object" ? item.sessionId?._id : item.sessionId;
          return !session || String(id) === session._id;
        }) ?? context.terms?.find((item) => item.isCurrent) ?? context.terms?.[0];
        setSessionId(session?._id ?? "");
        setTermId(term?._id ?? "");
        await offlineRepository.putCache(partition, "timetable-options", role, context, 30 * 60 * 1000);
      } else {
        const [sessionRows, termRows, childRows] = await Promise.all([
          apiRequest<Item[]>("/sessions", { token }),
          apiRequest<Item[]>("/terms", { token }),
          apiRequest<Child[]>("/parent/timetable/students", { token }),
        ]);
        setSessions(sessionRows);
        setTerms(termRows);
        setChildren(childRows);
        const session = sessionRows.find((item) => item.isCurrent) ?? sessionRows[0];
        const term = termRows.find((item) => {
          const id = typeof item.sessionId === "object" ? item.sessionId?._id : item.sessionId;
          return session && String(id) === session._id;
        }) ?? termRows.find((item) => item.isCurrent) ?? termRows[0];
        setSessionId(session?._id ?? "");
        setTermId(term?._id ?? "");
        setStudentId(childRows[0]?._id ?? "");
        await offlineRepository.putCache(partition, "timetable-options", role, {
          sessions: sessionRows, terms: termRows, children: childRows,
        }, 30 * 60 * 1000);
      }
      setOffline(false);
    } catch (caught) {
      const cached = await offlineRepository.getCache<Record<string, unknown>>(
        partition, "timetable-options", role, { allowStale: true }
      ).catch(() => null);
      if (cached) {
        const value = cached.value;
        setSessions((value.sessions as Item[]) ?? []);
        setTerms((value.terms as Item[]) ?? []);
        setChildren((value.children as Child[]) ?? []);
        const sessionRows = (value.sessions as Item[]) ?? [];
        const termRows = (value.terms as Item[]) ?? [];
        const session = sessionRows.find((item) => item.isCurrent) ?? sessionRows[0];
        const term = termRows.find((item) => {
          const id = typeof item.sessionId === "object" ? item.sessionId?._id : item.sessionId;
          return session && String(id) === session._id;
        }) ?? termRows.find((item) => item.isCurrent) ?? termRows[0];
        setSessionId(session?._id ?? "");
        setTermId(term?._id ?? "");
        setStudentId(((value.children as Child[]) ?? [])[0]?._id ?? "");
        setOffline(true);
      } else {
        setError(caught instanceof Error ? caught.message : "Unable to load timetable options.");
      }
    } finally {
      setLoading(false);
    }
  }, [role, user?.id, partition]);

  const loadTimetable = useCallback(async () => {
    const requestId = ++timetableRequestId.current;
    if (!sessionId || !termId || (role === "parent" && !studentId) || !user?.id) {
      setEntries([]);
      setOffline(false);
      setTimetableLoading(false);
      return;
    }
    const cacheKey = role === "teacher" ? `${sessionId}:${termId}` : `${sessionId}:${termId}:${studentId}`;
    setEntries([]);
    setOffline(false);
    setTimetableLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const query = new URLSearchParams({ sessionId, termId });
      const path = role === "teacher"
        ? `/teacher/timetable?${query.toString()}`
        : role === "student"
          ? `/student/timetable?${query.toString()}`
          : `/parent/timetable?${query.toString()}&studentId=${encodeURIComponent(studentId)}`;
      const result = await apiRequest<TimetableEntry[]>(path, { token });
      if (requestId !== timetableRequestId.current) return;
      setEntries(result);
      setOffline(false);
      await offlineRepository.putCache(
        partition,
        "timetable",
        cacheKey,
        result,
        30 * 60 * 1000,
      );
    } catch (caught) {
      if (requestId !== timetableRequestId.current) return;
      const cached = await offlineRepository.getCache<TimetableEntry[]>(
        partition, "timetable", cacheKey, { allowStale: true }
      ).catch(() => null);
      if (requestId !== timetableRequestId.current) return;
      if (cached) {
        setEntries(cached.value);
        setOffline(true);
      } else {
        setError(caught instanceof Error ? caught.message : "Unable to load timetable.");
        setEntries([]);
      }
    } finally {
      if (requestId === timetableRequestId.current) setTimetableLoading(false);
    }
  }, [role, sessionId, termId, studentId, user?.id, partition]);

  useEffect(() => { void loadOptions(); }, [loadOptions]);
  useEffect(() => {
    if (!loading) void loadTimetable();
    return () => { timetableRequestId.current += 1; };
  }, [loading, loadTimetable]);

  const grouped = entries.reduce<Record<string, TimetableEntry[]>>((groups, entry) => {
    (groups[entry.day] ??= []).push(entry);
    return groups;
  }, {});
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    .filter((day) => grouped[day]?.length);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Timetable</Text>
      <Text style={styles.subtitle}>{role === "teacher" ? "Your teaching schedule" : role === "student" ? "Your class schedule" : "Your child's class schedule"}</Text>
      {offline && <Text style={styles.offline}>Offline · showing saved timetable</Text>}
      {!!error && <Text style={styles.error}>{error}</Text>}

      {role === "parent" && (
        <>
          <Text style={styles.label}>Child</Text>
          <View style={styles.choices}>
            {children.map((child) => (
              <Pressable key={child._id} onPress={() => setStudentId(child._id)}>
                <Text style={[styles.choice, studentId === child._id && styles.choiceActive]}>
                  {[child.firstName, child.middleName, child.lastName].filter(Boolean).join(" ")}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      )}

      <Text style={styles.label}>Academic session</Text>
      <View style={styles.choices}>
        {sessions.map((item) => (
          <Pressable key={item._id} onPress={() => {
              setSessionId(item._id);
              const nextTerm = terms.find((term) => {
                const id = typeof term.sessionId === "object" ? term.sessionId?._id : term.sessionId;
                return String(id ?? "") === item._id && term.isCurrent;
              }) ?? terms.find((term) => {
                const id = typeof term.sessionId === "object" ? term.sessionId?._id : term.sessionId;
                return String(id ?? "") === item._id;
              });
              setTermId(nextTerm?._id ?? "");
              setEntries([]);
            }}>
            <Text style={[styles.choice, sessionId === item._id && styles.choiceActive]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Term</Text>
      <View style={styles.choices}>
        {terms.filter((item) => {
          const id = typeof item.sessionId === "object" ? item.sessionId?._id : item.sessionId;
          return !id || !sessionId || String(id) === sessionId;
        }).map((item) => (
          <Pressable key={item._id} onPress={() => setTermId(item._id)}>
            <Text style={[styles.choice, termId === item._id && styles.choiceActive]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>

      {loading || timetableLoading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : days.length ? days.map((day) => (
        <View key={day} style={styles.dayGroup}>
          <Text style={styles.dayTitle}>{day}</Text>
          {grouped[day].map((entry) => (
            <View key={entry._id} style={styles.entry}>
              <View style={styles.time}>
                <Text style={styles.timeText}>{entry.startTime || entry.periodName || "Period"}</Text>
                {!!entry.endTime && <Text style={styles.timeEnd}>{entry.endTime}</Text>}
              </View>
              <View style={styles.entryBody}>
                <Text style={styles.subject}>{entry.subjectId?.name || "Subject"}</Text>
                <Text style={styles.detail}>
                  {role === "teacher" ? entry.classId?.name : [entry.teacherId?.firstName, entry.teacherId?.lastName].filter(Boolean).join(" ")}
                </Text>
              </View>
            </View>
          ))}
        </View>
      )) : !error ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No timetable entries</Text>
          <Text style={styles.subtitle}>No schedule was found for the selected academic period.</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 40 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, marginTop: 6, lineHeight: 20 },
  label: { color: "#334155", fontSize: 13, fontWeight: "800", marginTop: 20, marginBottom: 9 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 12, fontWeight: "700" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  dayGroup: { marginTop: 25 },
  dayTitle: { color: "#142B3A", fontSize: 16, fontWeight: "900", marginBottom: 10 },
  entry: { flexDirection: "row", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 14, marginBottom: 8 },
  time: { width: 76, borderRightWidth: 1, borderRightColor: "#E2EAF0", paddingRight: 10, justifyContent: "center" },
  timeText: { color: "#0B6E99", fontSize: 12, fontWeight: "900" },
  timeEnd: { color: "#94A3B8", fontSize: 11, marginTop: 3 },
  entryBody: { flex: 1, paddingLeft: 13, justifyContent: "center" },
  subject: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  detail: { color: "#64748B", fontSize: 12, marginTop: 4 },
  offline: { color: "#8A4B08", backgroundColor: "#FFF2D8", borderRadius: 9, padding: 10, fontSize: 12, marginTop: 14 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  empty: { backgroundColor: "#FFFFFF", padding: 20, borderRadius: 13, marginTop: 22 },
  emptyTitle: { color: "#1E293B", fontWeight: "900", fontSize: 16 },
});
