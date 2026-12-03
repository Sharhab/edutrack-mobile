import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type SchoolClass = { _id: string; name: string; level?: string; code?: string; capacity?: number; isActive?: boolean };

export function ClassManagementScreen() {
  const { user } = useAuth();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [name, setName] = useState("");
  const [level, setLevel] = useState("");
  const [code, setCode] = useState("");
  const [capacity, setCapacity] = useState("40");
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
      setClasses(await apiRequest<SchoolClass[]>("/classes", { token }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load classes.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  async function createClass() {
    setError("");
    setMessage("");
    if (name.trim().length < 2) {
      setError("Class name must contain at least two characters.");
      return;
    }
    const parsedCapacity = Number(capacity);
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 0 || parsedCapacity > 10000) {
      setError("Enter a valid whole-number class capacity.");
      return;
    }
    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest("/classes", {
        method: "POST",
        token,
        body: {
          name: name.trim(),
          level: level.trim(),
          code: code.trim(),
          capacity: parsedCapacity,
          isActive: true,
        },
      });
      setName("");
      setLevel("");
      setCode("");
      setCapacity("40");
      setMessage("Class created successfully.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to create class.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Class management</Text>
      <Text style={styles.subtitle}>Create classes and review the classes registered for your school.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      <View style={styles.form}>
        <Text style={styles.sectionTitle}>Create a class</Text>
        <Text style={styles.label}>Class name *</Text>
        <TextInput value={name} onChangeText={setName} style={styles.input} placeholder="e.g. JSS 1" />
        <Text style={styles.label}>Level</Text>
        <TextInput value={level} onChangeText={setLevel} style={styles.input} placeholder="e.g. Junior Secondary" />
        <Text style={styles.label}>Class code</Text>
        <TextInput value={code} onChangeText={setCode} style={styles.input} placeholder="Optional code" />
        <Text style={styles.label}>Capacity</Text>
        <TextInput value={capacity} onChangeText={setCapacity} style={styles.input} keyboardType="number-pad" />
        <Pressable disabled={saving} onPress={() => void createClass()} style={[styles.submit, saving && styles.disabled]}>
          {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Create class</Text>}
        </Pressable>
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Existing classes ({classes.length})</Text>
        {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 20 }} /> : classes.map((item) => (
          <View key={item._id} style={styles.classCard}>
            <Text style={styles.className}>{item.name}</Text>
            <Text style={styles.classMeta}>{[item.level, item.code, item.capacity ? `Capacity ${item.capacity}` : ""].filter(Boolean).join(" · ")}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  form: { backgroundColor: "#FFFFFF", borderRadius: 14, borderWidth: 1, borderColor: "#E2EAF0", padding: 16, marginTop: 20 },
  section: { marginTop: 24 },
  sectionTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900" },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 14, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 12, color: "#1E293B", fontSize: 13 },
  submit: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 18 },
  submitText: { color: "#FFFFFF", fontWeight: "900" },
  disabled: { opacity: 0.55 },
  classCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 9 },
  className: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  classMeta: { color: "#64748B", fontSize: 11, marginTop: 5 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
