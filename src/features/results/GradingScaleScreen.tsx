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

type GradeBand = { grade: string; minScore: string; maxScore: string; remark: string };
const DEFAULT_BANDS: GradeBand[] = [
  { grade: "F", minScore: "0", maxScore: "39", remark: "Fail" },
  { grade: "E", minScore: "40", maxScore: "44", remark: "Pass" },
  { grade: "D", minScore: "45", maxScore: "49", remark: "Fair" },
  { grade: "C", minScore: "50", maxScore: "59", remark: "Good" },
  { grade: "B", minScore: "60", maxScore: "69", remark: "Very Good" },
  { grade: "A", minScore: "70", maxScore: "100", remark: "Excellent" },
];

export function GradingScaleScreen() {
  const { user } = useAuth();
  const [bands, setBands] = useState<GradeBand[]>([]);
  const [configured, setConfigured] = useState(false);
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
      const result = await apiRequest<{ configured: boolean; bands: Array<{ grade: string; minScore: number; maxScore: number; remark: string }> }>("/grading-scale", { token });
      setConfigured(result.configured);
      setBands(result.bands.length ? result.bands.map((band) => ({
        grade: band.grade,
        minScore: String(band.minScore),
        maxScore: String(band.maxScore),
        remark: band.remark,
      })) : DEFAULT_BANDS.map((band) => ({ ...band })));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load grading scale.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  function updateBand(index: number, key: keyof GradeBand, value: string) {
    setBands((current) => current.map((band, i) => i === index ? { ...band, [key]: value } : band));
  }

  function addBand() {
    if (bands.length >= 12) {
      setError("You can configure up to 12 grade bands.");
      return;
    }
    const last = bands[bands.length - 1];
    const nextMin = last ? String(Number(last.maxScore) + 1) : "0";
    setBands((current) => [...current, {
      grade: "",
      minScore: nextMin,
      maxScore: "100",
      remark: "",
    }]);
  }

  function removeBand(index: number) {
    setBands((current) => current.filter((_, i) => i !== index));
  }

  async function save() {
    setError("");
    setMessage("");
    if (!bands.length) {
      setError("Add at least one grade band.");
      return;
    }
    if (bands.length > 12) {
      setError("You can configure up to 12 grade bands.");
      return;
    }
    const normalized = bands.map((band) => ({
      grade: band.grade.trim(),
      minScore: Number(band.minScore),
      maxScore: Number(band.maxScore),
      remark: band.remark.trim(),
    })).sort((a, b) => a.minScore - b.minScore);

    if (normalized.some((band) => !band.grade || !band.remark || !Number.isFinite(band.minScore) || !Number.isFinite(band.maxScore) || band.minScore < 0 || band.maxScore > 100 || band.minScore >= band.maxScore)) {
      setError("Each band needs a unique grade, valid 0–100 score range and remark.");
      return;
    }
    if (normalized[0].minScore !== 0) {
      setError("The grading scale must start at 0 so every score can be graded.");
      return;
    }
    if (normalized[normalized.length - 1].maxScore !== 100) {
      setError("The grading scale must end at 100 so every score can be graded.");
      return;
    }
    for (let i = 1; i < normalized.length; i++) {
      const previous = normalized[i - 1];
      const current = normalized[i];
      if (current.minScore <= previous.maxScore) {
        setError(`The score ranges for ${previous.grade} and ${current.grade} overlap. Use non-overlapping inclusive ranges.`);
        return;
      }
      if (current.minScore !== previous.maxScore + 1) {
        setError(`There is a gap between ${previous.grade} (ending at ${previous.maxScore}) and ${current.grade} (starting at ${current.minScore}). Every score from 0 to 100 must belong to a grade band.`);
        return;
      }
    }
    if (new Set(normalized.map((band) => band.grade.toLowerCase())).size !== normalized.length) {
      setError("Grade labels must be unique.");
      return;
    }

    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<{ configured: boolean; bands: Array<{ grade: string; minScore: number; maxScore: number; remark: string }> }>("/grading-scale", {
        method: "PUT",
        token,
        body: { bands: normalized },
      });
      setConfigured(result.configured);
      setBands(result.bands.map((band) => ({
        grade: band.grade,
        minScore: String(band.minScore),
        maxScore: String(band.maxScore),
        remark: band.remark,
      })));
      setMessage("School grading scale saved successfully.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save grading scale.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <View style={styles.center}><ActivityIndicator color="#0B6E99" size="large" /></View>;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Grading scale</Text>
      <Text style={styles.subtitle}>Define the grade bands and remarks used by your school&apos;s result calculations and report cards.</Text>
      <Text style={styles.status}>{configured ? "A school grading scale is configured." : "No grading scale has been saved yet."}</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}

      {bands.map((band, index) => (
        <View key={index} style={styles.band}>
          <View style={styles.bandHeader}>
            <Text style={styles.bandTitle}>Grade band {index + 1}</Text>
            <Pressable onPress={() => removeBand(index)}><Text style={styles.remove}>Remove</Text></Pressable>
          </View>
          <Text style={styles.label}>Grade label</Text>
          <TextInput value={band.grade} onChangeText={(value) => updateBand(index, "grade", value)} style={styles.input} placeholder="e.g. A" />
          <View style={styles.scoreRow}>
            <View style={styles.scoreField}>
              <Text style={styles.label}>Minimum score</Text>
              <TextInput value={band.minScore} onChangeText={(value) => updateBand(index, "minScore", value)} keyboardType="decimal-pad" style={styles.input} />
            </View>
            <View style={styles.scoreField}>
              <Text style={styles.label}>Maximum score</Text>
              <TextInput value={band.maxScore} onChangeText={(value) => updateBand(index, "maxScore", value)} keyboardType="decimal-pad" style={styles.input} />
            </View>
          </View>
          <Text style={styles.label}>Remark</Text>
          <TextInput value={band.remark} onChangeText={(value) => updateBand(index, "remark", value)} style={styles.input} placeholder="e.g. Excellent" />
        </View>
      ))}

      <Pressable disabled={saving || bands.length >= 12} onPress={addBand} style={[styles.addButton, (saving || bands.length >= 12) && styles.disabled]}><Text style={styles.addText}>{bands.length >= 12 ? "Maximum of 12 grade bands reached" : "+ Add grade band"}</Text></Pressable>
      <Pressable disabled={saving || loading} onPress={() => void save()} style={[styles.saveButton, (saving || loading) && styles.disabled]}>
        {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>Save grading scale</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7FB" },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  status: { color: "#0B6E99", fontSize: 11, fontWeight: "800", marginTop: 15 },
  band: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 15, marginTop: 13 },
  bandHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  bandTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  remove: { color: "#B91C1C", fontSize: 10, fontWeight: "800" },
  label: { color: "#475569", fontSize: 11, fontWeight: "800", marginTop: 12, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 12 },
  scoreRow: { flexDirection: "row", gap: 8 },
  scoreField: { flex: 1 },
  addButton: { borderWidth: 1, borderColor: "#0B6E99", borderStyle: "dashed", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 16 },
  addText: { color: "#0B6E99", fontSize: 12, fontWeight: "900" },
  saveButton: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 12 },
  saveText: { color: "#FFFFFF", fontSize: 13, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
