import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type Scope = "school" | "level" | "class";
type AggregationMethod = "average" | "highest" | "selected";
type Component = { key: string; label: string; maxScore: string; enabled: boolean; order: number; aggregationMethod: AggregationMethod };
type ClassItem = { _id: string; name: string; level?: string };
type SchemeResponse = { scheme?: { name?: string; components?: Array<Omit<Component, "maxScore"> & { maxScore: number }> | null; version?: number } | null; inherited?: boolean };
const DEFAULTS: Component[] = [
  { key: "assignment", label: "Assignment", maxScore: "10", enabled: true, order: 0, aggregationMethod: "average" },
  { key: "ca1", label: "1st CA", maxScore: "10", enabled: true, order: 1, aggregationMethod: "average" },
  { key: "ca2", label: "2nd CA", maxScore: "10", enabled: true, order: 2, aggregationMethod: "average" },
  { key: "exam", label: "Exam", maxScore: "70", enabled: true, order: 3, aggregationMethod: "average" },
];
const cloneDefaults = () => DEFAULTS.map((item) => ({ ...item }));
const makeKey = (label: string) => label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "assessment";

export function ResultSchemeScreen() {
  const { user } = useAuth();
  const [scope, setScope] = useState<Scope>("school");
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedLevel, setSelectedLevel] = useState("");
  const [name, setName] = useState("Standard Results Scheme");
  const [components, setComponents] = useState<Component[]>(cloneDefaults());
  const [loading, setLoading] = useState(true);
  const [classesReady, setClassesReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [inherited, setInherited] = useState(false);
  const [version, setVersion] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const requestId = useRef(0);

  const levels = useMemo(() => Array.from(new Set(classes.map((item) => item.level?.trim()).filter((item): item is string => Boolean(item)))).sort(), [classes]);
  const enabledTotal = components.filter((item) => item.enabled).reduce((sum, item) => sum + (Number(item.maxScore) || 0), 0);
  const enabledCount = components.filter((item) => item.enabled).length;

  const loadClasses = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const rows = await apiRequest<ClassItem[]>("/classes", { token });
      setClasses(Array.isArray(rows) ? rows : []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load classes.");
    } finally {
      setLoading(false);
      setClassesReady(true);
    }
  }, [user?.id]);

  useEffect(() => { void loadClasses(); }, [loadClasses]);

  useEffect(() => () => { requestId.current += 1; }, []);

  const loadScheme = useCallback(async () => {
    if ((scope === "class" && !selectedClassId) || (scope === "level" && !selectedLevel)) {
      requestId.current += 1;
      setName("Standard Results Scheme"); setComponents(cloneDefaults()); setConfigured(false); setInherited(false); setVersion(null); setLoading(false); return;
    }
    const currentRequestId = ++requestId.current;
    setLoading(true); setError(""); setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const params = scope === "class" ? `?classId=${encodeURIComponent(selectedClassId)}`
        : scope === "level" ? `?level=${encodeURIComponent(selectedLevel)}` : "";
      const result = await apiRequest<SchemeResponse>(`/result-scheme${params}`, { token });
      if (currentRequestId !== requestId.current) return;
      if (result.scheme) {
        setName(result.scheme.name || "Standard Results Scheme");
        setComponents((result.scheme.components ?? cloneDefaults()).map((item, index) => ({
          key: item.key, label: item.label, maxScore: String(item.maxScore), enabled: item.enabled !== false,
          order: index, aggregationMethod: item.aggregationMethod || "average",
        })));
        setConfigured(true); setInherited(Boolean(result.inherited));
        setVersion(Number.isFinite(Number(result.scheme.version)) ? Number(result.scheme.version) : null);
      } else {
        setName("Standard Results Scheme"); setComponents(cloneDefaults()); setConfigured(false); setInherited(false); setVersion(null);
      }
    } catch (cause) {
      if (currentRequestId === requestId.current) setError(cause instanceof Error ? cause.message : "Unable to load assessment scheme.");
    } finally { if (currentRequestId === requestId.current) setLoading(false); }
  }, [scope, selectedClassId, selectedLevel]);

  useEffect(() => { if (classesReady) void loadScheme(); }, [classesReady, loadScheme]);

  function update(index: number, field: keyof Component, value: string | boolean) {
    setComponents((current) => current.map((item, i) => i === index ? { ...item, [field]: value } : item));
    setError(""); setMessage("");
  }
  function addComponent() {
    if (components.length >= 12) { setError("You can add a maximum of 12 components."); return; }
    const label = `Assessment ${components.length + 1}`;
    const base = makeKey(label); let key = base; let suffix = 1;
    while (components.some((item) => item.key === key)) key = `${base}_${++suffix}`;
    setComponents((current) => [...current, { key, label, maxScore: "10", enabled: true, order: current.length, aggregationMethod: "average" }]);
  }
  function removeComponent(index: number) {
    if (components.length <= 1) { setError("At least one component is required."); return; }
    setComponents((current) => current.filter((_, i) => i !== index).map((item, order) => ({ ...item, order })));
  }
  async function save() {
    setError(""); setMessage("");
    if (!name.trim()) { setError("Enter a name for this assessment scheme."); return; }
    if (!components.length || components.length > 12) { setError("Add between 1 and 12 assessment components."); return; }
    const keys = new Set<string>();
    for (const item of components) {
      if (!item.label.trim() || !/^[a-z][a-z0-9_]*$/.test(item.key) || keys.has(item.key)) { setError("Each component needs a unique valid key and label."); return; }
      keys.add(item.key);
      const max = Number(item.maxScore);
      if (!Number.isFinite(max) || max <= 0 || max > 100) { setError(`Enter a valid maximum score for ${item.label}.`); return; }
    }
    if (!enabledCount || Math.abs(enabledTotal - 100) >= 0.001) { setError(`Enabled components must total exactly 100. Current total: ${enabledTotal.toFixed(2)}.`); return; }
    if (scope === "class" && !selectedClassId) { setError("Select a class."); return; }
    if (scope === "level" && !selectedLevel) { setError("Select an academic level."); return; }
    const saveScope = scope;
    const saveClassId = selectedClassId;
    const saveLevel = selectedLevel;
    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const payload: Record<string, unknown> = {
        scope, name: name.trim(), totalMax: 100,
        components: components.map((item, order) => ({ key: item.key.trim().toLowerCase(), label: item.label.trim(), maxScore: Number(item.maxScore), enabled: item.enabled, order, aggregationMethod: item.aggregationMethod })),
      };
      if (scope === "class") payload.classId = selectedClassId;
      if (scope === "level") payload.level = selectedLevel;
      const saved = await apiRequest<{ name?: string; components?: Array<Omit<Component, "maxScore"> & { maxScore: number }>; version?: number }>("/result-scheme", { method: "PUT", token, body: payload });
      if (saveScope !== scope || saveClassId !== selectedClassId || saveLevel !== selectedLevel) return;
      if (saved.components) setComponents(saved.components.map((item, order) => ({ ...item, maxScore: String(item.maxScore), order })));
      setName(saved.name || name); setConfigured(true); setInherited(false);
      setVersion(Number.isFinite(Number(saved.version)) ? Number(saved.version) : null);
      setMessage("Assessment scheme saved successfully.");
    } catch (cause) {
      if (saveScope === scope && saveClassId === selectedClassId && saveLevel === selectedLevel) setError(cause instanceof Error ? cause.message : "Unable to save assessment scheme.");
    } finally { setSaving(false); }
  }

  if (loading && !classes.length) return <View style={styles.center}><ActivityIndicator size="large" color="#0B6E99" /></View>;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Results assessment scheme</Text>
      <Text style={styles.subtitle}>Configure flexible assessment components for the whole school, an academic level or an individual class. Enabled components must total 100 marks.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      <Text style={styles.label}>Apply scheme to</Text>
      <View style={styles.chips}>
        {(["school", "level", "class"] as Scope[]).map((item) => <Pressable key={item} onPress={() => setScope(item)} style={[styles.chip, scope === item && styles.active]}><Text style={[styles.chipText, scope === item && styles.activeText]}>{item === "school" ? "Whole school" : item === "level" ? "Academic level" : "Class"}</Text></Pressable>)}
      </View>
      {scope === "level" && <>
        <Text style={styles.label}>Academic level</Text>
        <View style={styles.chips}>{levels.map((level) => <Pressable key={level} onPress={() => setSelectedLevel(level)} style={[styles.chip, selectedLevel === level && styles.active]}><Text style={[styles.chipText, selectedLevel === level && styles.activeText]}>{level}</Text></Pressable>)}</View>
      </>}
      {scope === "class" && <>
        <Text style={styles.label}>Class</Text>
        <View style={styles.chips}>{classes.map((item) => <Pressable key={item._id} onPress={() => setSelectedClassId(item._id)} style={[styles.chip, selectedClassId === item._id && styles.active]}><Text style={[styles.chipText, selectedClassId === item._id && styles.activeText]}>{item.name}</Text></Pressable>)}</View>
      </>}
      <View style={styles.status}><Text style={styles.statusText}>{configured ? inherited ? "Using an inherited scheme; saving here creates an override." : "A scheme is configured for this scope." : "No saved scheme for this scope; showing standard defaults."}</Text>{version !== null && <Text style={styles.statusText}>Version {version}</Text>}</View>
      <TextInput value={name} onChangeText={setName} placeholder="Scheme name" style={styles.input} />
      <View style={styles.total}><Text style={styles.totalLabel}>Enabled components total</Text><Text style={styles.totalValue}>{enabledTotal.toFixed(2)} / 100</Text></View>
      {components.map((item, index) => <View key={item.key} style={styles.component}>
        <View style={styles.componentHead}>
          <Text style={styles.componentTitle}>{item.label || `Component ${index + 1}`}</Text>
          <Pressable onPress={() => removeComponent(index)}><Text style={styles.remove}>Remove</Text></Pressable>
        </View>
        <Text style={styles.label}>Label</Text>
        <TextInput value={item.label} onChangeText={(value) => update(index, "label", value)} style={styles.input} />
        <Text style={styles.label}>Maximum score</Text>
        <TextInput value={item.maxScore} onChangeText={(value) => update(index, "maxScore", value)} keyboardType="decimal-pad" style={styles.input} />
        <Text style={styles.label}>Aggregation method</Text>
        <View style={styles.chips}>{(["average", "highest", "selected"] as AggregationMethod[]).map((method) => <Pressable key={method} onPress={() => update(index, "aggregationMethod", method)} style={[styles.chip, item.aggregationMethod === method && styles.active]}><Text style={[styles.chipText, item.aggregationMethod === method && styles.activeText]}>{method}</Text></Pressable>)}</View>
        <Pressable onPress={() => update(index, "enabled", !item.enabled)} style={styles.toggle}><Text style={styles.toggleText}>{item.enabled ? "✓ Enabled" : "○ Disabled"}</Text></Pressable>
        <Text style={styles.hint}>Key: {item.key} · order {index + 1}</Text>
      </View>)}
      <Pressable onPress={addComponent} style={styles.add}><Text style={styles.addText}>+ Add component</Text></Pressable>
      <Pressable disabled={saving || loading} onPress={() => void save()} style={[styles.save, (saving || loading) && styles.disabled]}>{saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>Save assessment scheme</Text>}</Pressable>
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" }, content: { padding: 18, paddingTop: 54, paddingBottom: 45 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB" },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" }, title: { color: "#142B3A", fontSize: 25, fontWeight: "900", marginTop: 20 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 }, label: { color: "#334155", fontSize: 11, fontWeight: "800", marginTop: 13, marginBottom: 7 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 }, chip: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9 },
  active: { backgroundColor: "#DFF2FA", borderColor: "#0B6E99" }, chipText: { color: "#475569", fontSize: 11, fontWeight: "800", textTransform: "capitalize" }, activeText: { color: "#075985" },
  status: { marginTop: 15, padding: 11, borderRadius: 9, backgroundColor: "#EAF4F9", gap: 4 }, statusText: { color: "#36546A", fontSize: 10, fontWeight: "700" },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 12 },
  total: { marginTop: 15, padding: 13, backgroundColor: "#FFFFFF", borderRadius: 10, flexDirection: "row", justifyContent: "space-between" }, totalLabel: { color: "#475569", fontSize: 11, fontWeight: "800" }, totalValue: { color: "#0B6E99", fontWeight: "900" },
  component: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 13, marginTop: 12 }, componentHead: { flexDirection: "row", justifyContent: "space-between" }, componentTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900" }, remove: { color: "#B91C1C", fontSize: 10, fontWeight: "800" },
  hint: { color: "#94A3B8", fontSize: 10, marginTop: 8 }, toggle: { alignSelf: "flex-start", marginTop: 12, backgroundColor: "#E6F4FA", padding: 9, borderRadius: 8 }, toggleText: { color: "#075985", fontSize: 11, fontWeight: "900" },
  add: { borderWidth: 1, borderStyle: "dashed", borderColor: "#0B6E99", borderRadius: 10, padding: 13, alignItems: "center", marginTop: 14 }, addText: { color: "#0B6E99", fontWeight: "900" },
  save: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 12 }, saveText: { color: "#FFFFFF", fontSize: 13, fontWeight: "900" }, disabled: { opacity: 0.5 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 }, success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
