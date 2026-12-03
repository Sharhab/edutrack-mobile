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

type Student = { _id: string; firstName: string; lastName: string; admissionNumber: string };
type ParentProfile = {
  _id: string;
  userId?: { firstName?: string; lastName?: string; email?: string; phone?: string };
  occupation?: string;
  address?: string;
  relationshipToStudent?: string;
  studentIds?: Array<string | { _id: string }>;
  isActive?: boolean;
};

export function ParentEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudents, setSelectedStudents] = useState<string[]>([]);
  const [profile, setProfile] = useState<ParentProfile | null>(null);
  const [form, setForm] = useState({
    firstName: "", lastName: "", phone: "", occupation: "", address: "",
    relationshipToStudent: "", isActive: true,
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
      const [parent, studentRows] = await Promise.all([
        apiRequest<ParentProfile>(`/parents/${encodeURIComponent(id)}`, { token }),
        apiRequest<Student[]>("/students", { token }),
      ]);
      setProfile(parent);
      setStudents(studentRows);
      setSelectedStudents((parent.studentIds || []).map((item) => typeof item === "string" ? item : item._id));
      setForm({
        firstName: parent.userId?.firstName || "",
        lastName: parent.userId?.lastName || "",
        phone: parent.userId?.phone || "",
        occupation: parent.occupation || "",
        address: parent.address || "",
        relationshipToStudent: parent.relationshipToStudent || "",
        isActive: parent.isActive !== false,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load parent profile.");
    } finally {
      setLoading(false);
    }
  }, [user?.id, id]);

  useEffect(() => { void load(); }, [load]);

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function toggleStudent(studentId: string) {
    setSelectedStudents((current) => current.includes(studentId)
      ? current.filter((item) => item !== studentId)
      : [...current, studentId]);
  }

  async function save() {
    if (form.firstName.trim().length < 2 || form.lastName.trim().length < 2) {
      setError("First name and last name are required.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(`/parents/${encodeURIComponent(id)}`, {
        method: "PUT",
        token,
        body: {
          ...form,
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          phone: form.phone.trim(),
          occupation: form.occupation.trim(),
          address: form.address.trim(),
          relationshipToStudent: form.relationshipToStudent.trim(),
          studentIds: selectedStudents,
        },
      });
      setMessage("Parent profile and linked students updated.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update parent.");
    } finally {
      setSaving(false);
    }
  }


  function deleteParent() {
    Alert.alert("Delete parent account?", "This removes the parent login and parent profile. This action cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => { void (async () => {
        try {
          const token = await sessionStorage.getToken();
          if (!token) throw new Error("Please sign in again.");
          await apiRequest(`/parents/${encodeURIComponent(id)}`, { method: "DELETE", token });
          router.back();
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : "Unable to delete parent.");
        }
      })(); } },
    ]);
  }


  function deleteParent() {
    Alert.alert("Delete parent account?", "This removes the parent login and parent profile. This action cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => { void (async () => {
        try {
          const token = await sessionStorage.getToken();
          if (!token) throw new Error("Please sign in again.");
          await apiRequest(`/parents/${encodeURIComponent(id)}`, { method: "DELETE", token });
          router.back();
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : "Unable to delete parent.");
        }
      })(); } },
    ]);
  }

  if (loading) return <View style={styles.center}><ActivityIndicator color="#0B6E99" size="large" /></View>;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Edit parent or guardian</Text>
      <Text style={styles.subtitle}>{profile?.userId?.email || "Parent profile"}</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {([
        ["firstName", "First name"], ["lastName", "Last name"], ["phone", "Phone"],
        ["occupation", "Occupation"], ["address", "Address"], ["relationshipToStudent", "Relationship to student"],
      ] as Array<[keyof typeof form, string]>).map(([key, label]) => (
        <View key={key}>
          <Text style={styles.label}>{label}</Text>
          <TextInput value={String(form[key])} onChangeText={(value) => update(key as keyof typeof form, value as never)} style={styles.input} />
        </View>
      ))}
      <Text style={styles.label}>Linked students</Text>
      <View style={styles.choices}>
        {students.map((student) => (
          <Pressable key={student._id} onPress={() => toggleStudent(student._id)}>
            <Text style={[styles.choice, selectedStudents.includes(student._id) && styles.choiceActive]}>{student.firstName} {student.lastName} · {student.admissionNumber}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Parent account active</Text>
        <Pressable onPress={() => update("isActive", !form.isActive)}><Text style={[styles.choice, form.isActive && styles.choiceActive]}>{form.isActive ? "Active" : "Inactive"}</Text></Pressable>
      </View>
      <Pressable disabled={saving} onPress={() => void save()} style={[styles.save, saving && styles.disabled]}>
        {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>Save changes</Text>}
      </Pressable>
      <Pressable onPress={deleteParent} style={styles.deleteButton}><Text style={styles.deleteText}>Delete parent account</Text></Pressable>
      <Pressable onPress={deleteParent} style={styles.deleteButton}><Text style={styles.deleteText}>Delete parent account</Text></Pressable>
      <Pressable onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>Back to directory</Text></Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB" },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 25, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 12, marginTop: 6 },
  label: { color: "#334155", fontSize: 11, fontWeight: "800", marginTop: 15, marginBottom: 6 },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 12, color: "#1E293B", fontSize: 12 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 8, fontSize: 10, fontWeight: "700" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 18 },
  switchLabel: { color: "#334155", fontSize: 11, fontWeight: "800" },
  save: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 15, alignItems: "center", marginTop: 22 },
  saveText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  deleteButton: { backgroundColor: "#FFF1F0", borderRadius: 10, padding: 13, alignItems: "center", marginTop: 10 },
  deleteText: { color: "#B91C1C", fontSize: 11, fontWeight: "900" },
  deleteButton: { backgroundColor: "#FFF1F0", borderRadius: 10, padding: 13, alignItems: "center", marginTop: 10 },
  deleteText: { color: "#B91C1C", fontSize: 11, fontWeight: "900" },
  back: { alignSelf: "center", padding: 13 },
  backText: { color: "#64748B", fontSize: 11, fontWeight: "800" },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
