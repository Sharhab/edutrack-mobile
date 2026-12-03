import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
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
import { offlineRepository } from "@/database/offlineRepository";

type DirectoryType = "students" | "teachers" | "parents" | "classes";
type DirectoryItem = Record<string, unknown> & { _id?: string; id?: string };
type Field = { key: string; label: string; multiline?: boolean; keyboardType?: "default" | "email-address" | "phone-pad" | "number-pad" };

const endpoints: Record<DirectoryType, string> = {
  students: "/students",
  teachers: "/teachers",
  parents: "/parents",
  classes: "/classes",
};

const fields: Record<DirectoryType, Field[]> = {
  students: [
    { key: "firstName", label: "First name" },
    { key: "middleName", label: "Middle name" },
    { key: "lastName", label: "Last name" },
    { key: "admissionNumber", label: "Admission number" },
    { key: "gender", label: "Gender (male or female)" },
    { key: "classId", label: "Class ID" },
    { key: "status", label: "Status (active, inactive, suspended, graduated)" },
    { key: "phone", label: "Phone", keyboardType: "phone-pad" },
    { key: "email", label: "Email", keyboardType: "email-address" },
  ],
  teachers: [
    { key: "firstName", label: "First name" },
    { key: "middleName", label: "Middle name" },
    { key: "lastName", label: "Last name" },
    { key: "employeeId", label: "Employee ID" },
    { key: "email", label: "Email", keyboardType: "email-address" },
    { key: "phone", label: "Phone", keyboardType: "phone-pad" },
    { key: "status", label: "Status (active or inactive)" },
    { key: "classIds", label: "Assigned class IDs (comma separated)" },
  ],
  parents: [
    { key: "firstName", label: "First name" },
    { key: "lastName", label: "Last name" },
    { key: "phone", label: "Phone", keyboardType: "phone-pad" },
    { key: "occupation", label: "Occupation" },
    { key: "relationshipToStudent", label: "Relationship to student" },
    { key: "address", label: "Address", multiline: true },
    { key: "studentIds", label: "Linked student IDs (comma separated)" },
    { key: "isActive", label: "Account active (true or false)" },
  ],
  classes: [
    { key: "name", label: "Class name" },
    { key: "level", label: "Level" },
    { key: "code", label: "Class code" },
    { key: "capacity", label: "Capacity", keyboardType: "number-pad" },
  ],
};

function related(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function itemTitle(item: DirectoryItem, type: DirectoryType) {
  if (type === "classes") return String(item.name ?? "Unnamed class");
  const account = related(item.userId);
  const name = [item.firstName ?? account.firstName, item.middleName, item.lastName ?? account.lastName].filter(Boolean).join(" ");
  return name || String(item.name ?? item.email ?? account.email ?? "Unnamed record");
}

function itemSubtitle(item: DirectoryItem, type: DirectoryType) {
  if (type === "students") return [item.admissionNumber, item.gender, related(item.classId).name].filter(Boolean).join(" · ");
  if (type === "teachers") {
    const account = related(item.userId);
    return [item.employeeId, account.email, account.phone].filter(Boolean).join(" · ");
  }
  if (type === "parents") {
    const account = related(item.userId);
    const children = Array.isArray(item.studentIds) ? item.studentIds.length : 0;
    return [account.email, account.phone, `${children} linked student(s)`].filter(Boolean).join(" · ");
  }
  return [item.code, item.level, item.capacity ? `Capacity ${item.capacity}` : ""].filter(Boolean).join(" · ");
}

function initialForm(item: DirectoryItem, type: DirectoryType): Record<string, string> {
  const account = related(item.userId);
  const classId = related(item.classId);
  const classIds = Array.isArray(item.classIds) ? item.classIds.map((v) => String(related(v)._id ?? v)).join(", ") : "";
  const studentIds = Array.isArray(item.studentIds) ? item.studentIds.map((v) => String(related(v)._id ?? v)).join(", ") : "";
  const source: Record<string, unknown> = {
    ...item,
    firstName: item.firstName ?? account.firstName,
    lastName: item.lastName ?? account.lastName,
    email: item.email ?? account.email,
    phone: item.phone ?? account.phone,
    classId: classId._id ?? item.classId,
    classIds,
    studentIds,
    isActive: item.isActive ?? account.isActive,
  };
  return Object.fromEntries(fields[type].map((field) => [field.key, String(source[field.key] ?? "")]));
}

export function SchoolDirectoryScreen() {
  const { user } = useAuth();
  const [type, setType] = useState<DirectoryType>("students");
  const [items, setItems] = useState<DirectoryItem[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<DirectoryItem | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<DirectoryItem[]>(endpoints[type], { token });
      setItems(result);
      setOffline(false);
      await offlineRepository.putCache(
        { accountId: user.id, schoolId: user.schoolId },
        "school-directory",
        type,
        result,
        10 * 60 * 1000,
      );
    } catch (caught) {
      const cached = await offlineRepository.getCache<DirectoryItem[]>(
        { accountId: user.id, schoolId: user.schoolId },
        "school-directory",
        type,
        { allowStale: true },
      ).catch(() => null);
      if (cached) {
        setItems(cached.value);
        setOffline(true);
      } else {
        setError(caught instanceof Error ? caught.message : "Unable to load directory.");
      }
    } finally {
      setLoading(false);
    }
  }, [type, user?.id, user?.schoolId]);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return items;
    return items.filter((item) =>
      [itemTitle(item, type), itemSubtitle(item, type)].join(" ").toLowerCase().includes(normalized)
    );
  }, [items, query, type]);

  function openEditor(item: DirectoryItem) {
    setEditing(item);
    setForm(initialForm(item, type));
    setError("");
  }

  async function saveEdit() {
    if (!editing?._id) return;
    setSaving(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const payload: Record<string, unknown> = {};
      for (const field of fields[type]) {
        const value = form[field.key]?.trim() ?? "";
        if (type === "teachers" && field.key === "classIds") {
          payload.classIds = value ? value.split(",").map((id) => id.trim()).filter(Boolean) : [];
        } else if (type === "classes" && field.key === "capacity") {
          const number = Number(value);
          if (!Number.isInteger(number) || number < 0) throw new Error("Capacity must be a non-negative whole number.");
          payload.capacity = number;
        } else {
          payload[field.key] = value;
        }
      }
      await apiRequest(`${endpoints[type]}/${encodeURIComponent(editing._id)}`, {
        method: "PUT",
        token,
        body: payload,
      });
      setEditing(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update record.");
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete(item: DirectoryItem) {
    if (!item._id) return;
    Alert.alert(
      "Delete record?",
      `This will permanently delete ${itemTitle(item, type)}. This action cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => { void deleteItem(item); } },
      ],
    );
  }

  async function deleteItem(item: DirectoryItem) {
    if (!item._id) return;
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(`${endpoints[type]}/${encodeURIComponent(item._id)}`, { method: "DELETE", token });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to delete record.");
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>School directory</Text>
      <Text style={styles.subtitle}>Browse, update and manage your school's students, teachers, parents and classes.</Text>
      <View style={styles.tabs}>
        {(["students", "teachers", "parents", "classes"] as DirectoryType[]).map((value) => (
          <Pressable key={value} onPress={() => { setType(value); setQuery(""); setError(""); }}>
            <Text style={[styles.tab, type === value && styles.tabActive]}>{value[0].toUpperCase() + value.slice(1)}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput value={query} onChangeText={setQuery} placeholder={`Search ${type}…`} style={styles.search} autoCapitalize="none" />
      {offline && <Text style={styles.offline}>Offline · saved directory may be out of date. Editing is unavailable until online.</Text>}
      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : filtered.map((item, index) => (
        <View key={String(item._id ?? item.id ?? index)} style={styles.item}>
          <View style={styles.itemHeader}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemTitle}>{itemTitle(item, type)}</Text>
              {!!itemSubtitle(item, type) && <Text style={styles.itemSubtitle}>{itemSubtitle(item, type)}</Text>}
              {typeof item.status === "string" && <Text style={styles.status}>{item.status}</Text>}
            </View>
            <View style={styles.actions}>
              <Pressable disabled={offline} onPress={() => openEditor(item)} style={styles.editButton}><Text style={styles.editText}>Edit</Text></Pressable>
              <Pressable disabled={offline} onPress={() => confirmDelete(item)} style={styles.deleteButton}><Text style={styles.deleteText}>Delete</Text></Pressable>
            </View>
          </View>
        </View>
      ))}
      {!loading && !filtered.length && !error && <View style={styles.empty}><Text style={styles.itemTitle}>No matching records</Text><Text style={styles.subtitle}>Try another search or select a different directory.</Text></View>}

      <Modal visible={Boolean(editing)} animationType="slide" onRequestClose={() => setEditing(null)}>
        <ScrollView style={styles.modalScreen} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
          <Text style={styles.brand}>EduTrack</Text>
          <Text style={styles.title}>Edit {({ students: "student", teachers: "teacher", parents: "parent", classes: "class" } as Record<DirectoryType, string>)[type]}</Text>
          <Text style={styles.subtitle}>Changes are saved to your school's records.</Text>
          {fields[type].map((field) => (
            <View key={field.key}>
              <Text style={styles.fieldLabel}>{field.label}</Text>
              <TextInput
                value={form[field.key] ?? ""}
                onChangeText={(value) => setForm((current) => ({ ...current, [field.key]: value }))}
                style={[styles.search, field.multiline && styles.multiline]}
                keyboardType={field.keyboardType ?? "default"}
                autoCapitalize={field.keyboardType === "email-address" ? "none" : "sentences"}
                multiline={field.multiline}
              />
            </View>
          ))}
          {type === "parents" && <Text style={styles.hint}>Email cannot be changed here. Linked student IDs must belong to this school.</Text>}
          {!!error && <Text style={styles.error}>{error}</Text>}
          <Pressable disabled={saving} onPress={() => void saveEdit()} style={[styles.saveButton, saving && styles.disabled]}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>Save changes</Text>}
          </Pressable>
          <Pressable onPress={() => setEditing(null)} style={styles.cancelButton}><Text style={styles.cancelText}>Cancel</Text></Pressable>
        </ScrollView>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 20 },
  tab: { color: "#64748B", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9, fontSize: 11, fontWeight: "800" },
  tabActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  search: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 11, padding: 13, marginTop: 15, color: "#1E293B", fontSize: 13 },
  offline: { color: "#8A4B08", backgroundColor: "#FFF2D8", borderRadius: 9, padding: 10, marginTop: 13, fontSize: 11 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 13, fontSize: 12 },
  item: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 9 },
  itemHeader: { flexDirection: "row", alignItems: "center" },
  itemCopy: { flex: 1, paddingRight: 8 },
  itemTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  itemSubtitle: { color: "#64748B", fontSize: 11, marginTop: 5 },
  status: { color: "#0B6E99", fontSize: 10, fontWeight: "800", marginTop: 6, textTransform: "capitalize" },
  actions: { gap: 6 },
  editButton: { backgroundColor: "#DFF2FA", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  editText: { color: "#075985", fontSize: 11, fontWeight: "900" },
  deleteButton: { backgroundColor: "#FFF1F0", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  deleteText: { color: "#B91C1C", fontSize: 11, fontWeight: "900" },
  empty: { backgroundColor: "#FFFFFF", padding: 20, borderRadius: 12, marginTop: 18 },
  modalScreen: { flex: 1, backgroundColor: "#F3F7FB" },
  modalContent: { padding: 20, paddingTop: 60, paddingBottom: 50 },
  fieldLabel: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 16, marginBottom: 2 },
  multiline: { minHeight: 85, textAlignVertical: "top" },
  hint: { color: "#64748B", fontSize: 11, lineHeight: 18, marginTop: 14 },
  saveButton: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 15, alignItems: "center", marginTop: 24 },
  saveText: { color: "#FFFFFF", fontWeight: "900" },
  cancelButton: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 11, padding: 14, alignItems: "center", marginTop: 10 },
  cancelText: { color: "#475569", fontWeight: "800" },
  disabled: { opacity: 0.55 },
});
