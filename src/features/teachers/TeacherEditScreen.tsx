import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type SchoolClass = { _id: string; name: string };
type TeacherProfile = {
  _id: string;
  employeeId?: string;
  classIds?: Array<string | { _id: string }>;
  status?: "active" | "inactive";
  userId?: { firstName?: string; lastName?: string; email?: string; phone?: string };
};

export function TeacherEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [form, setForm] = useState({
    firstName: "", lastName: "", email: "", phone: "", employeeId: "", status: "active" as "active" | "inactive",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!user?.id || !id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [teacher, classRows] = await Promise.all([
        apiRequest<TeacherProfile>(`/teachers/${encodeURIComponent(id)}`, { token }),
        apiRequest<SchoolClass[]>("/classes", { token }),
      ]);
      setProfile(teacher);
      setClasses(classRows);
      setSelectedClasses((teacher.classIds ?? []).map((item) => typeof item === "string" ? item : item._id));
      setForm({
        firstName: teacher.userId?.firstName || "",
        lastName: teacher.userId?.lastName || "",
        email: teacher.userId?.email || "",
        phone: teacher.userId?.phone || "",
        employeeId: teacher.employeeId || "",
        status: teacher.status || "active",
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load teacher.");
    } finally {
      setLoading(false);
    }
  }, [user?.id, id]);

  useEffect(() => { void load(); }, [load]);

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function toggleClass(classId: string) {
    setSelectedClasses((current) => current.includes(classId)
      ? current.filter((item) => item !== classId)
      : [...current, classId]);
  }

  async function save() {
    if (form.firstName.trim().length < 2 || form.lastName.trim().length < 2 || !selectedClasses.length) {
      setError("First name, last name and at least one class assignment are required.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(`/teachers/${encodeURIComponent(id)}`, {
        method: "PUT",
        token,
        body: { ...form, classIds: selectedClasses },
      });
      setMessage("Teacher profile and class assignments updated.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update teacher.");
    } finally {
      setSaving(false);
    }
  }

 
  function deleteRecord() {
    Alert.alert("Delete teacher?", "This permanently removes the teacher record and associated school login.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => { void (async () => {
        try {
          const token = await sessionStorage.getToken();
          if (!token) throw new Error("Please sign in again.");
          await apiRequest(`/teachers/${encodeURIComponent(id)}`, { method: "DELETE", token });
          router.back();
        } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to delete teacher."); }
      })(); } },
    ]);
  }

  if (loading) return <View style={styles.center}><ActivityIndicator color="#0B6E99" size="large" /></View>;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Edit teacher</Text>
      <Text style={styles.subtitle}>{form.employeeId || profile?.employeeId || "Teacher profile"}</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {([
        ["firstName", "First name"], ["lastName", "Last name"], ["employeeId", "Employee ID"], ["email", "Email"], ["phone", "Phone"],
      ] as Array<[keyof typeof form, string]>).map(([key, label]) => (
        <View key={key}>
          <Text style={styles.label}>{label}</Text>
          <TextInput value={form[key]} onChangeText={(value) => update(key, value)} style={styles.input} autoCapitalize={key === "email" ? "none" : "words"} />
        </View>
      ))}
      <Text style={styles.label}>Assigned classes *</Text>
      <View style={styles.choices}>
        {classes.map((item) => (
          <Pressable key={item._id} onPress={() => toggleClass(item._id)}>
            <Text style={[styles.choice, selectedClasses.includes(item._id) && styles.choiceActive]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>Status</Text>
      <View style={styles.choices}>
        {(["active", "inactive"] as const).map((value) => <Pressable key={value} onPress={() => update("status", value)}><Text style={[styles.choice, form.status === value && styles.choiceActive]}>{value}</Text></Pressable>)}
      </View>
      <Pressable disabled={saving} onPress={() => void save()} style={[styles.save, saving && styles.disabled]}>
        {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>Save changes</Text>}
      </Pressable>
      <Pressable onPress={deleteRecord} style={styles.deleteButton}><Text style={styles.deleteText}>Delete teacher</Text></Pressable>
      <Pressable onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>Back to directory</Text></Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB" },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, marginTop: 6 },
  label: { color: "#334155", fontSize: 11, fontWeight: "800", marginTop: 15, marginBottom: 6 },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 12, color: "#1E293B", fontSize: 12 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 10, fontWeight: "800", textTransform: "capitalize" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  save: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 15, alignItems: "center", marginTop: 22 },
  saveText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  deleteButton: { backgroundColor: "#FFF1F0", borderRadius: 10, padding: 13, alignItems: "center", marginTop: 10 },
  deleteText: { color: "#B91C1C", fontSize: 11, fontWeight: "900" },
  back: { alignSelf: "center", padding: 13 },
  backText: { color: "#64748B", fontSize: 11, fontWeight: "800" },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
