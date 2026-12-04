import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type Announcement = { _id: string; title: string; message: string; audience?: string; createdAt?: string };
type Audience = "all" | "teachers" | "parents" | "students";

export function AnnouncementManagementScreen() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState<Audience>("all");
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      setItems(await apiRequest<Announcement[]>("/announcements", { token }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load announcements."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  function resetForm() {
    setTitle(""); setMessage(""); setAudience("all"); setEditingId("");
  }

  function edit(item: Announcement) {
    setEditingId(item._id); setTitle(item.title); setMessage(item.message);
    setAudience((["all", "teachers", "parents", "students"].includes(String(item.audience)) ? item.audience : "all") as Audience);
    setError(""); setNotice("");
  }

  async function save() {
    if (title.trim().length < 2 || message.trim().length < 2) {
      setError("Enter an announcement title and message.");
      return;
    }
    setSaving(true); setError(""); setNotice("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(editingId ? `/announcements/${editingId}` : "/announcements", {
        method: editingId ? "PUT" : "POST",
        token,
        body: { title: title.trim(), message: message.trim(), audience },
      });
      setNotice(editingId ? "Announcement updated." : "Announcement published.");
      resetForm();
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save announcement."); }
    finally { setSaving(false); }
  }

  function remove(item: Announcement) {
    Alert.alert("Delete announcement?", `Delete “${item.title}”?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => { void (async () => {
        try {
          const token = await sessionStorage.getToken();
          if (!token) throw new Error("Please sign in again.");
          await apiRequest(`/announcements/${item._id}`, { method: "DELETE", token });
          await load();
        } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to delete announcement."); }
      })(); } },
    ]);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>School announcements</Text>
      <Text style={styles.subtitle}>Publish updates to everyone or target teachers, parents or students.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!notice && <Text style={styles.success}>{notice}</Text>}
      <View style={styles.form}>
        <Text style={styles.sectionTitle}>{editingId ? "Edit announcement" : "New announcement"}</Text>
        <Text style={styles.label}>Title</Text>
        <TextInput value={title} onChangeText={setTitle} style={styles.input} placeholder="Announcement title" />
        <Text style={styles.label}>Message</Text>
        <TextInput value={message} onChangeText={setMessage} style={[styles.input, styles.multiline]} multiline placeholder="Write your announcement…" />
        <Text style={styles.label}>Audience</Text>
        <View style={styles.choices}>{(["all", "teachers", "parents", "students"] as Audience[]).map((value) => <Pressable key={value} onPress={() => setAudience(value)}><Text style={[styles.choice, audience === value && styles.choiceActive]}>{value}</Text></Pressable>)}</View>
        <Pressable disabled={saving} onPress={() => void save()} style={[styles.submit, saving && styles.disabled]}><Text style={styles.submitText}>{saving ? "Saving…" : editingId ? "Save changes" : "Publish announcement"}</Text></Pressable>
        {!!editingId && <Pressable onPress={resetForm} style={styles.cancel}><Text style={styles.cancelText}>Cancel editing</Text></Pressable>}
      </View>
      <Text style={styles.sectionTitle}>Published announcements ({items.length})</Text>
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 25 }} /> : items.map((item) => (
        <View key={item._id} style={styles.card}>
          <Text style={styles.itemTitle}>{item.title}</Text>
          <Text style={styles.audience}>{item.audience || "all"}</Text>
          <Text style={styles.itemMessage}>{item.message}</Text>
          <View style={styles.actions}>
            <Pressable onPress={() => edit(item)}><Text style={styles.edit}>Edit</Text></Pressable>
            <Pressable onPress={() => remove(item)}><Text style={styles.delete}>Delete</Text></Pressable>
          </View>
        </View>
      ))}
      {!loading && !items.length && <Text style={styles.helper}>No announcements have been published.</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  form: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 14, padding: 15, marginTop: 20 },
  sectionTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900", marginTop: 22, marginBottom: 10 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 14, marginBottom: 6 },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 12, color: "#1E293B", fontSize: 13 },
  multiline: { minHeight: 100, textAlignVertical: "top" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 11, paddingVertical: 8, fontSize: 10, fontWeight: "800", textTransform: "capitalize" },
  choiceActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  submit: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 18 },
  submitText: { color: "#FFFFFF", fontWeight: "900", fontSize: 12 },
  cancel: { padding: 12, alignItems: "center", marginTop: 5 },
  cancelText: { color: "#64748B", fontWeight: "800", fontSize: 11 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 9 },
  itemTitle: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  audience: { alignSelf: "flex-start", color: "#075985", backgroundColor: "#DFF2FA", borderRadius: 7, paddingHorizontal: 8, paddingVertical: 5, fontSize: 9, fontWeight: "900", textTransform: "capitalize", marginTop: 7 },
  itemMessage: { color: "#475569", fontSize: 12, lineHeight: 19, marginTop: 9 },
  actions: { flexDirection: "row", gap: 18, marginTop: 13 },
  edit: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  delete: { color: "#B91C1C", fontSize: 11, fontWeight: "900" },
  helper: { color: "#829AB1", fontSize: 12, marginTop: 10 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", padding: 10, borderRadius: 9, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", padding: 10, borderRadius: 9, marginTop: 14, fontSize: 12 },
  disabled: { opacity: 0.55 },
});
