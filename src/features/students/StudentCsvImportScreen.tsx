import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type ClassRow = { _id: string; name: string };
type StudentImportRow = {
  admissionNumber: string; firstName: string; lastName: string; gender: "male" | "female";
  classId: string; parentIds: string[]; middleName?: string; dateOfBirth?: string;
  email?: string; phone?: string; address?: string;
};

function parseCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        field += '"'; index++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field.trim()); field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index++;
      row.push(field.trim()); field = "";
      if (row.some((value) => value.length)) rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }
  row.push(field.trim());
  if (row.some((value) => value.length)) rows.push(row);
  if (quoted) throw new Error("The CSV contains an unclosed quoted field.");
  return rows;
}

function toStudentRows(source: string, fallbackClassId: string): StudentImportRow[] {
  const parsed = parseCsv(source);
  if (parsed.length < 2) throw new Error("Paste a CSV header and at least one student row.");
  const headers = parsed[0].map((value) => value.trim().toLowerCase().replace(/\s+/g, ""));
  const required = ["admissionnumber", "firstname", "lastname"];
  const missing = required.filter((name) => !headers.includes(name));
  if (missing.length) throw new Error(`Missing required CSV column(s): ${missing.join(", ")}.`);

  return parsed.slice(1).map((values, index) => {
    const record = Object.fromEntries(headers.map((header, column) => [header, values[column] ?? ""]));
    const admissionNumber = String(record.admissionnumber ?? "").trim();
    const firstName = String(record.firstname ?? "").trim();
    const lastName = String(record.lastname ?? "").trim();
    const genderValue = String(record.gender ?? "male").trim().toLowerCase();
    if (!admissionNumber || firstName.length < 2 || lastName.length < 2) {
      throw new Error(`Row ${index + 2}: admission number, first name and last name are required.`);
    }
    if (!["male", "female"].includes(genderValue)) {
      throw new Error(`Row ${index + 2}: gender must be male or female.`);
    }
    const classId = String(record.classid ?? fallbackClassId).trim();
    if (!classId) throw new Error(`Row ${index + 2}: select a class or provide classId.`);
    return {
      admissionNumber, firstName, lastName,
      gender: genderValue as "male" | "female",
      classId,
      parentIds: String(record.parentids ?? "").split(";").map((id) => id.trim()).filter(Boolean),
      ...(record.middlename ? { middleName: String(record.middlename).trim() } : {}),
      ...(record.dateofbirth ? { dateOfBirth: String(record.dateofbirth).trim() } : {}),
      ...(record.email ? { email: String(record.email).trim().toLowerCase() } : {}),
      ...(record.phone ? { phone: String(record.phone).trim() } : {}),
      ...(record.address ? { address: String(record.address).trim() } : {}),
    };
  });
}

const SAMPLE = "admissionNumber,firstName,lastName,gender\nSTU001,Amina,Yusuf,female\nSTU002,Abdullahi,Musa,male";

export function StudentCsvImportScreen() {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classId, setClassId] = useState("");
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<StudentImportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<ClassRow[]>("/classes", { token });
      setClasses(result);
      if (result[0]?._id) setClassId(result[0]._id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load classes."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const selectedClass = classes.find((item) => item._id === classId);

  function buildPreview() {
    setError(""); setMessage("");
    try {
      const rows = toStudentRows(csv, classId);
      setPreview(rows);
      setMessage(`Validated ${rows.length} student row(s). Review the preview before importing.`);
    } catch (cause) {
      setPreview([]);
      setError(cause instanceof Error ? cause.message : "Unable to parse CSV.");
    }
  }

  async function importRows() {
    if (!preview.length) { setError("Preview and validate the CSV before importing."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<Record<string, unknown>>("/students/bulk-upsert", {
        method: "POST", token, body: { students: preview },
      });
      setMessage(`Import completed. ${JSON.stringify(result)}`);
      setCsv(""); setPreview([]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Student import failed."); }
    finally { setSaving(false); }
  }

  const previewRows = useMemo(() => preview.slice(0, 8), [preview]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Import students from CSV</Text>
      <Text style={styles.subtitle}>Paste CSV content copied from a spreadsheet. The app validates the rows before sending them to your school.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : (
        <>
          <Text style={styles.label}>Default class for imported students</Text>
          <View style={styles.chips}>{classes.map((item) => <Pressable key={item._id} onPress={() => { setClassId(item._id); setPreview([]); }}><Text style={[styles.chip, classId === item._id && styles.chipActive]}>{item.name}</Text></Pressable>)}</View>
          <View style={styles.help}>
            <Text style={styles.helpTitle}>Required columns</Text>
            <Text style={styles.helpText}>admissionNumber, firstName, lastName</Text>
            <Text style={styles.helpText}>Optional: gender, classId, parentIds, middleName, dateOfBirth, email, phone, address.</Text>
            <Text style={styles.helpText}>For parentIds, separate multiple IDs with semicolons. If classId is omitted, the selected class is used.</Text>
          </View>
          <Text style={styles.label}>CSV content</Text>
          <TextInput value={csv} onChangeText={(value) => { setCsv(value); setPreview([]); }} style={styles.csvInput} multiline autoCapitalize="none" placeholder={SAMPLE} />
          <Pressable onPress={() => setCsv(SAMPLE)} style={styles.sample}><Text style={styles.sampleText}>Load sample CSV</Text></Pressable>
          <Pressable disabled={!csv.trim() || !classId} onPress={buildPreview} style={styles.previewButton}><Text style={styles.previewText}>Validate & preview rows</Text></Pressable>
          {!!preview.length && (
            <>
              <Text style={styles.sectionTitle}>Preview ({preview.length} rows)</Text>
              {previewRows.map((row) => <View key={row.admissionNumber} style={styles.row}><Text style={styles.studentName}>{row.firstName} {row.lastName}</Text><Text style={styles.meta}>{row.admissionNumber} · {row.gender} · {classes.find((item) => item._id === row.classId)?.name ?? selectedClass?.name}</Text></View>)}
              {preview.length > previewRows.length && <Text style={styles.meta}>Showing first {previewRows.length} of {preview.length} rows.</Text>}
              <Pressable disabled={saving} onPress={() => void importRows()} style={[styles.submit, saving && styles.disabled]}>{saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Import {preview.length} students</Text>}</Pressable>
            </>
          )}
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
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 18, marginBottom: 7 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: { color: "#475569", backgroundColor: "#FFFFFF", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 9, paddingHorizontal: 11, paddingVertical: 8, fontSize: 10, fontWeight: "800" },
  chipActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  help: { backgroundColor: "#E8F4F8", borderRadius: 11, padding: 13, marginTop: 18 },
  helpTitle: { color: "#075985", fontSize: 12, fontWeight: "900" },
  helpText: { color: "#376477", fontSize: 10, lineHeight: 16, marginTop: 5 },
  csvInput: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, minHeight: 180, padding: 12, color: "#1E293B", fontSize: 12, textAlignVertical: "top" },
  sample: { alignSelf: "flex-start", paddingVertical: 9 },
  sampleText: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  previewButton: { backgroundColor: "#DFF2FA", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 8 },
  previewText: { color: "#075985", fontWeight: "900", fontSize: 12 },
  sectionTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900", marginTop: 22, marginBottom: 8 },
  row: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 10, padding: 12, marginTop: 7 },
  studentName: { color: "#1E293B", fontSize: 12, fontWeight: "900" },
  meta: { color: "#64748B", fontSize: 10, marginTop: 4 },
  submit: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 18 },
  submitText: { color: "#FFFFFF", fontWeight: "900" },
  disabled: { opacity: 0.55 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
