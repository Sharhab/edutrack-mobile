import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type SchoolClass = { _id: string; name: string };
type Subject = {
  _id: string;
  name: string;
  code?: string;
  description?: string;
  category?: string;
  isCore?: boolean;
  classIds?: Array<string | { _id: string }>;
  isActive?: boolean;
};

const categories = ["general", "core", "science", "commercial", "arts", "vocational", "elective"];

export function SubjectManagementScreen() {
  const { user } = useAuth();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [editingId, setEditingId] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("general");
  const [isCore, setIsCore] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [classRows, subjectRows] = await Promise.all([
        apiRequest<SchoolClass[]>("/classes", { token }),
        apiRequest<Subject[]>("/subjects", { token }),
      ]);
      setClasses(classRows);
      setSubjects(subjectRows);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load subjects.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  function toggleClass(id: string) {
    setSelectedClasses((current) => current.includes(id)
      ? current.filter((item) => item !== id)
      : [...current, id]);
  }

  function beginEdit(subject: Subject) {
    setEditingId(subject._id);
    setName(subject.name);
    setCode(subject.code || "");
    setDescription(subject.description || "");
    setCategory(subject.category || "general");
    setIsCore(Boolean(subject.isCore));
    setIsActive(subject.isActive !== false);
    setSelectedClasses((subject.classIds || []).map((item) => typeof item === "string" ? item : item._id));
    setMessage("");
  }

  function resetForm() {
    setEditingId("");
    setName("");
    setCode("");
    setDescription("");
    setCategory("general");
    setIsCore(false);
    setIsActive(true);
    setSelectedClasses([]);
  }

  async function save() {
    if (name.trim().length < 2) {
      setError("Subject name must contain at least two characters.");
      return;
    }
    if (!selectedClasses.length) {
      setError("Assign the subject to at least one class.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const body = {
        name: name.trim(),
        code: code.trim(),
        description: description.trim(),
        category,
        isCore,
        classIds: selectedClasses,
        isActive,
      };
      if (editingId) {
        await apiRequest(`/subjects/${encodeURIComponent(editingId)}`, { method: "PUT", token, body });
      } else {
        await apiRequest("/subjects", { method: "POST", token, body });
      }
      setMessage(editingId ? "Subject updated." : "Subject created.");
      resetForm();
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save subject.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Subject management</Text>
      <Text style={styles.subtitle}>Create subjects and control exactly which classes can use each subject.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      <View style={styles.form}>
        <Text style={styles.sectionTitle}>{editingId ? "Edit subject" : "Create subject"}</Text>
        <Text style={styles.label}>Subject name *</Text>
        <TextInput value={name} onChangeText={setName} style={styles.input} placeholder="e.g. Mathematics" />
        <Text style={styles.label}>Subject code</Text>
        <TextInput value={code} onChangeText={setCode} style={styles.input} placeholder="Optional code" />
        <Text style={styles.label}>Description</Text>
        <TextInput value={description} onChangeText={setDescription} style={styles.input} placeholder="Optional description" />
        <Text style={styles.label}>Category</Text>
        <View style={styles.choices}>{categories.map((item) => <Pressable key={item} onPress={() => setCategory(item)}><Text style={[styles.choice, category === item && styles.choiceActive]}>{item}</Text></Pressable>)}</View>
        <Text style={styles.label}>Assigned classes *</Text>
        <View style={styles.choices}>{classes.map((item) => <Pressable key={item._id} onPress={() => toggleClass(item._id)}><Text style={[styles.choice, selectedClasses.includes(item._id) && styles.choiceActive]}>{item.name}</Text></Pressable>)}</View>
        <View style={styles.switchRow}><Text style={styles.switchLabel}>Core subject</Text><Switch value={isCore} onValueChange={setIsCore} /></View>
        <View style={styles.switchRow}><Text style={styles.switchLabel}>Active</Text><Switch value={isActive} onValueChange={setIsActive} /></View>
        <Pressable disabled={saving} onPress={() => void save()} style={[styles.save, saving && styles.disabled]}><Text style={styles.saveText}>{saving ? "Saving…" : editingId ? "Update subject" : "Create subject"}</Text></Pressable>
        {editingId ? <Pressable onPress={resetForm} style={styles.cancel}><Text style={styles.cancelText}>Cancel editing</Text></Pressable> : null}
      </View>

      <Text style={styles.sectionTitle}>Subjects ({subjects.length})</Text>
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 20 }} /> : subjects.map((subject) => (
        <View key={subject._id} style={styles.subjectCard}>
          <View style={styles.subjectHeader}>
            <Text style={styles.subjectName}>{subject.name}</Text>
            <Text style={styles.meta}>{subject.isActive === false ? "Inactive" : "Active"}</Text>
          </View>
          <Text style={styles.meta}>{subject.code || "No code"} · {subject.category || "general"} · {subject.isCore ? "Core" : "Elective"}</Text>
          <Text style={styles.meta}>Classes: {(subject.classIds || []).map((item) => {
            const id = typeof item === "string" ? item : item._id;
            return classes.find((row) => row._id === id)?.name || "";
          }).filter(Boolean).join(", ")}</Text>
          <Pressable onPress={() => beginEdit(subject)} style={styles.edit}><Text style={styles.editText}>Edit subject</Text></Pressable>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  form: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 15, marginTop: 18 },
  sectionTitle: { color: "#1E293B", fontSize: 15, fontWeight: "900", marginTop: 22, marginBottom: 9 },
  label: { color: "#475569", fontSize: 11, fontWeight: "800", marginTop: 12, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 12 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  choice: { color: "#475569", backgroundColor: "#F1F5F9", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7, fontSize: 10, fontWeight: "800", textTransform: "capitalize" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA" },
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 13 },
  switchLabel: { color: "#334155", fontSize: 11, fontWeight: "800" },
  save: { backgroundColor: "#0B6E99", borderRadius: 9, padding: 13, alignItems: "center", marginTop: 16 },
  saveText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  cancel: { alignSelf: "center", padding: 10 },
  cancelText: { color: "#64748B", fontSize: 10, fontWeight: "800" },
  subjectCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 9 },
  subjectHeader: { flexDirection: "row", justifyContent: "space-between" },
  subjectName: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  meta: { color: "#64748B", fontSize: 10, marginTop: 5 },
  edit: { alignSelf: "flex-start", backgroundColor: "#E4F4FA", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, marginTop: 10 },
  editText: { color: "#075985", fontSize: 10, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
