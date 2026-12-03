import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type GradeBand = { grade: string; minScore: string; maxScore: string; remark: string };

const defaultBands: GradeBand[] = [
  { grade: "A", minScore: "70", maxScore: "100", remark: "Excellent" },
  { grade: "B", minScore: "60", maxScore: "70", remark: "Very Good" },
  { grade: "C", minScore: "50", maxScore: "60", remark: "Good" },
  { grade: "D", minScore: "45", maxScore: "50", remark: "Pass" },
  { grade: "E", minScore: "40", maxScore: "45", remark: "Fair" },
  { grade: "F", minScore: "0", maxScore: "40", remark: "Needs Improvement" },
];

export function GradingScaleScreen() {
  const [bands, setBands] = useState<GradeBand[]>(defaultBands);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<{ configured: boolean; bands: Array<{ grade: string; minScore: number; maxScore: number; remark: string }> }>("/grading-scale", { token });
      if (result.configured && result.bands.length) {
        setBands(result.bands.map((band) => ({
          grade: band.grade,
          minScore: String(band.minScore),
          maxScore: String(band.maxScore),
          remark: band.remark,
        })));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load grading scale.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  function update(index: number, key: keyof GradeBand, value: string) {
    setBands((current) => current.map((band, i) => i === index ? { ...band, [key]: value } : band));
  }

  function addBand() {
    setBands((current) => [...current, { grade: "", minScore: "", maxScore: "", remark: "" }]);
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
    const payload = bands.map((band) => ({
      grade: band.grade.trim(),
      minScore: Number(band.minScore),
      maxScore: Number(band.maxScore),
      remark: band.remark.trim(),
    }));
    if (payload.some((band) => !band.grade || !band.remark || !Number.isFinite(band.minScore) || !Number.isFinite(band.maxScore))) {
      setError("Complete every grade label, score range and remark.");
      return;
    }
    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<{ bands: Array<{ grade: string; minScore: number; maxScore: number; remark: string }> }>("/grading-scale", {
        method: "PUT", token, body: { bands: payload },
      });
      setBands(result.bands.map((band) => ({ grade: band.grade, minScore: String(band.minScore), maxScore: String(band.maxScore), remark: band.remark })));
      setMessage("School grading scale saved. Grade ranges must cover 0–100 without gaps or overlaps.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save grading scale.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Grading scale</Text>
      <Text style={styles.subtitle}>Configure the grade bands and remarks used by your school's result and report-card workflows.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 35 }} /> : (
        <>
          {bands.map((band, index) => (
            <View key={index} style={styles.band}>
              <View style={styles.bandHeader}>
                <Text style={styles.bandTitle}>Grade band {index + 1}</Text>
                <Pressable onPress={() => removeBand(index)}><Text style={styles.remove}>Remove</Text></Pressable>
              </View>
              <Text style={styles.label}>Grade label</Text>
              <TextInput value={band.grade} onChangeText={(value) => update(index, "grade", value)} style={styles.input} placeholder="e.g. A" />
              <View style={styles.range}>
                <View style={styles.rangeField}>
                  <Text style={styles.label}>Minimum score</Text>
                  <TextInput value={band.minScore} onChangeText={(value) => update(index, "minScore", value)} style={styles.input} keyboardType="decimal-pad" placeholder="0" />
                </View>
                <View style={styles.rangeField}>
                  <Text style={styles.label}>Maximum score</Text>
                  <TextInput value={band.maxScore} onChangeText={(value) => update(index, "maxScore", value)} style={styles.input} keyboardType="decimal-pad" placeholder="100" />
                </View>
              </View>
              <Text style={styles.label}>Remark</Text>
              <TextInput value={band.remark} onChangeText={(value) => update(index, "remark", value)} style={styles.input} placeholder="e.g. Excellent" />
            </View>
          ))}
          <Pressable onPress={addBand} style={styles.add}><Text style={styles.addText}>+ Add grade band</Text></Pressable>
          <Text style={styles.helper}>The API validates the final ranges: start at 0, end at 100, no gaps, no overlaps, and unique grade labels.</Text>
          <Pressable disabled={saving} onPress={() => void save()} style={[styles.submit, saving && styles.disabled]}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Save grading scale</Text>}
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  band: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 13, padding: 15, marginTop: 13 },
  bandHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  bandTitle: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  remove: { color: "#B91C1C", fontSize: 11, fontWeight: "800" },
  label: { color: "#334155", fontSize: 11, fontWeight: "800", marginTop: 13, marginBottom: 6 },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 13 },
  range: { flexDirection: "row", gap: 10 },
  rangeField: { flex: 1 },
  add: { borderWidth: 1, borderColor: "#0B6E99", borderStyle: "dashed", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 15 },
  addText: { color: "#0B6E99", fontSize: 12, fontWeight: "900" },
  helper: { color: "#829AB1", fontSize: 11, lineHeight: 17, marginTop: 13 },
  submit: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 20 },
  submitText: { color: "#FFFFFF", fontWeight: "900" },
  disabled: { opacity: 0.55 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
