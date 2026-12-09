import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File as ExpoFile } from "expo-file-system";
import { apiUpload, apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type ClassOption = { _id: string; name: string };
type ImportRow = {
  rowNumber: number;
  admissionNumber: string;
  admissionNumberGenerated?: boolean;
  firstName: string;
  middleName?: string;
  lastName: string;
  gender?: string;
  dateOfBirth?: string;
  className?: string;
  classId?: string | null;
  matchedClassName?: string;
  phone?: string;
  email?: string;
  status: "ready" | "incomplete" | "invalid" | "duplicate";
  warnings: string[];
};
type Preview = {
  schoolName?: string;
  total: number;
  ready: number;
  incomplete: number;
  invalid: number;
  duplicates: number;
  headers: string[];
  rows: ImportRow[];
};
type ExecuteResult = {
  total: number;
  created: number;
  failed: number;
  loginAccountsNote?: string;
  results?: Array<{ rowNumber?: number | null; student?: string; error?: string; admissionNumber?: string }>;
};

const allowedTypes = [
  "text/csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

export function SmartStudentImportScreen() {
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<ExecuteResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [classes, setClasses] = useState<ClassOption[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const token = await sessionStorage.getToken();
        if (!token) return;
        const rows = await apiRequest<ClassOption[]>("/classes", { token });
        if (!cancelled) setClasses(rows);
      } catch {
        // Preview still provides class matching; the import endpoint remains authoritative.
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const readyRows = useMemo(
    () => preview?.rows.filter((row) => row.status === "ready") ?? [],
    [preview],
  );

  const chooseFile = async () => {
    setError("");
    setResult(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: allowedTypes,
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const selected = picked.assets[0];
      const extension = selected.name.toLowerCase().split(".").pop();
      if (!["csv", "xlsx", "docx"].includes(extension ?? "")) {
        throw new Error("Choose a CSV, XLSX or DOCX file. Legacy XLS is not supported.");
      }
      setFile(selected);
      setPreview(null);
      setColumnMapping({});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to select the file.");
    }
  };

  const analyze = async () => {
    if (!file) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      // Use Expo's native File/Blob implementation. Passing a plain { uri, name, type }
      // object as a FormData part is not supported by the current iOS fetch runtime.
      const nativeFile = new ExpoFile(file.uri);
      const form = new FormData();
      form.append("columnMapping", JSON.stringify(columnMapping));
      form.append("file", nativeFile);
      const data = await apiUpload<Preview>("/data-import/students/preview", form, token);
      setPreview(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to analyze this file.");
    } finally {
      setLoading(false);
    }
  };

  const updateRow = (rowNumber: number, patch: Partial<ImportRow>) => {
    setPreview(current => {
      if (!current) return current;
      const rows = current.rows.map(row => row.rowNumber === rowNumber ? { ...row, ...patch } : row);
      const admissions = new Set<string>();
      const normalized = rows.map(row => {
        const key = row.admissionNumber.trim().toLowerCase();
        const duplicate = Boolean(key && admissions.has(key));
        if (key) admissions.add(key);
        const missing = row.firstName.trim().length < 2 || row.lastName.trim().length < 2 || !row.admissionNumber.trim() || !row.classId;
        const invalid = Boolean(row.gender && !["male", "female"].includes(row.gender.toLowerCase()))
          || Boolean(row.dateOfBirth && !/^\d{4}-\d{2}-\d{2}$/.test(row.dateOfBirth));
        const status: ImportRow["status"] = duplicate ? "duplicate" : invalid ? "invalid" : missing ? "incomplete" : "ready";
        return { ...row, status, warnings: [
          ...(row.firstName.trim().length < 2 ? ["First name is required"] : []),
          ...(row.lastName.trim().length < 2 ? ["Last name is required"] : []),
          ...(!row.admissionNumber.trim() ? ["Admission number is required"] : []),
          ...(!row.classId ? ["Select or match a valid school class"] : []),
          ...(invalid ? ["Gender or date of birth is invalid"] : []),
          ...(invalid ? ["Gender or date of birth is invalid"] : []),
          ...(duplicate ? ["Duplicate admission number in this import"] : []),
        ] };
      });
      const ready = normalized.filter(row => row.status === "ready").length;
      return { ...current, rows: normalized, ready, incomplete: normalized.filter(row => row.status === "incomplete").length,
        duplicates: normalized.filter(row => row.status === "duplicate").length,
        invalid: normalized.filter(row => row.status === "invalid").length };
    });
  };

  const importReadyRows = async () => {
    if (!preview || readyRows.length === 0) return;
    setSaving(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const data = await apiRequest<ExecuteResult>("/data-import/students/execute", {
        method: "POST",
        token,
        body: { rows: readyRows },
      });
      setResult(data);
      setPreview(null);
      setFile(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Student import failed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Smart student import</Text>
      <Text style={styles.subtitle}>
        Upload a school register and let EduTrack recognize columns, match classes,
        generate missing admission numbers and check duplicates before saving.
      </Text>

      <View style={styles.support}>
        <Text style={styles.supportTitle}>Supported files</Text>
        <Text style={styles.supportText}>CSV · Excel workbook (.xlsx) · Word register (.docx)</Text>
        <Text style={styles.supportText}>Maximum 2,000 students and 10 MB per file. Legacy .xls files are not supported.</Text>
      </View>

      <Pressable onPress={() => void chooseFile()} style={styles.choose}>
        <Text style={styles.chooseText}>{file ? "Choose a different file" : "Select student register"}</Text>
      </Pressable>
      {file && (
        <View style={styles.fileCard}>
          <Text style={styles.fileName}>{file.name}</Text>
          <Text style={styles.fileMeta}>{file.size ? (file.size / 1024).toFixed(1) + " KB" : "File selected"}</Text>
        </View>
      )}
      <Pressable disabled={!file || loading} onPress={() => void analyze()} style={[styles.primary, (!file || loading) && styles.disabled]}>
        {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Analyze & preview</Text>}
      </Pressable>

      {!!error && <Text style={styles.error}>{error}</Text>}

      {preview && (
        <View style={styles.review}>
          <Text style={styles.sectionTitle}>Import preview</Text>
          {!!preview.schoolName && <Text style={styles.school}>{preview.schoolName}</Text>}
          <View style={styles.stats}>
            <Stat label="Total" value={preview.total} />
            <Stat label="Ready" value={preview.ready} />
            <Stat label="Incomplete" value={preview.incomplete} />
            <Stat label="Invalid / duplicate" value={preview.invalid + preview.duplicates} />
          </View>
          <Text style={styles.note}>No records have been saved yet. Review and correct the extracted rows below. Only rows marked Ready will be submitted.</Text>
          <View style={styles.mappingCard}>
            <Text style={styles.mappingTitle}>Match spreadsheet columns</Text>
            <Text style={styles.note}>Choose the header used for each field, then analyze again to apply the mapping.</Text>
            {([
              ["firstName","First name"],["middleName","Middle name"],["lastName","Last name"],
              ["admissionNumber","Admission number"],["className","Class / arm"],["gender","Gender"],
              ["dateOfBirth","Date of birth"],["phone","Phone"],["email","Email"],
            ] as [string,string][]).map(([field,label]) => (
              <View key={field} style={styles.mappingRow}>
                <Text style={styles.mappingLabel}>{label}</Text>
                <View style={styles.mappingChoices}>
                  <Pressable onPress={() => setColumnMapping(current => ({...current,[field]:""}))}>
                    <Text style={[styles.mappingChoice,!columnMapping[field]&&styles.mappingChoiceActive]}>Auto</Text>
                  </Pressable>
                  {preview.headers.map(header => (
                    <Pressable key={header} onPress={() => setColumnMapping(current => ({...current,[field]:header}))}>
                      <Text style={[styles.mappingChoice,columnMapping[field]===header&&styles.mappingChoiceActive]}>{header}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}
            <Pressable disabled={loading} onPress={() => void analyze()} style={styles.remapButton}>
              <Text style={styles.remapText}>Apply mapping and re-analyze</Text>
            </Pressable>
          </View>
          {preview.rows.map((row) => (
            <View key={row.rowNumber} style={styles.row}>
              <View style={styles.rowTop}>
                <Text style={styles.rowName}>Row {row.rowNumber} · {row.status.toUpperCase()}</Text>
                <Text style={[styles.status, row.status === "ready" ? styles.good : styles.warn]}>{row.status.toUpperCase()}</Text>
              </View>
              <Text style={styles.detail}>Admission: {row.admissionNumber || "Not supplied"}{row.admissionNumberGenerated ? " · generated" : ""}</Text>
              <Text style={styles.detail}>Class: {row.matchedClassName || row.className || "Not matched"}</Text>
              <View style={styles.mappingChoices}>
                {classes.map(item => (
                  <Pressable key={item._id} onPress={() => updateRow(row.rowNumber, { classId: item._id, matchedClassName: item.name, className: item.name })}>
                    <Text style={[styles.mappingChoice, row.classId === item._id && styles.mappingChoiceActive]}>{item.name}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.detail}>Gender</Text>
              <View style={styles.mappingChoices}>
                {(["male", "female"] as const).map(value => <Pressable key={value} onPress={() => updateRow(row.rowNumber, { gender: value })}><Text style={[styles.mappingChoice, row.gender?.toLowerCase() === value && styles.mappingChoiceActive]}>{value}</Text></Pressable>)}
              </View>
              <TextInput style={styles.rowInput} value={row.dateOfBirth || ""} placeholder="Date of birth (YYYY-MM-DD)" onChangeText={value => updateRow(row.rowNumber, { dateOfBirth: value })} />
              <TextInput style={styles.rowInput} value={row.phone || ""} placeholder="Phone (optional)" onChangeText={value => updateRow(row.rowNumber, { phone: value })} />
              <TextInput style={styles.rowInput} value={row.email || ""} placeholder="Email (optional)" autoCapitalize="none" onChangeText={value => updateRow(row.rowNumber, { email: value })} />
              {row.warnings.map((warning, index) => <Text key={index} style={styles.warning}>• {warning}</Text>)}
            </View>
          ))}
          {preview.incomplete + preview.invalid + preview.duplicates > 0 && (
            <Text style={styles.note}>Rows needing attention are excluded. Correct the source file and analyze it again to include them.</Text>
          )}
          <Pressable disabled={!readyRows.length || saving} onPress={() => void importReadyRows()} style={[styles.primary, (!readyRows.length || saving) && styles.disabled]}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Import {readyRows.length} ready students</Text>}
          </Pressable>
        </View>
      )}

      {result && (
        <View style={styles.result}>
          <Text style={styles.sectionTitle}>Import completed</Text>
          <Text style={styles.resultText}>Created: {result.created} · Failed: {result.failed} · Submitted: {result.total}</Text>
          {!!result.loginAccountsNote && <Text style={styles.note}>{result.loginAccountsNote}</Text>}
          {result.results?.filter((item) => item.error).map((item, index) => (
            <Text key={index} style={styles.warning}>Row {item.rowNumber ?? "?"}: {item.error}</Text>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 48 },
  brand: { color: "#0B6E99", fontSize: 16, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 20 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 7 },
  support: { backgroundColor: "#E8F4F8", padding: 14, borderRadius: 12, marginTop: 18 },
  supportTitle: { color: "#075985", fontSize: 12, fontWeight: "900" },
  supportText: { color: "#376477", fontSize: 11, lineHeight: 17, marginTop: 5 },
  choose: { borderWidth: 1, borderStyle: "dashed", borderColor: "#0B6E99", borderRadius: 12, padding: 18, alignItems: "center", marginTop: 18, backgroundColor: "#FFFFFF" },
  chooseText: { color: "#075985", fontSize: 13, fontWeight: "900" },
  fileCard: { backgroundColor: "#FFFFFF", borderRadius: 10, padding: 12, marginTop: 10, borderWidth: 1, borderColor: "#DCE6EE" },
  fileName: { color: "#1E293B", fontWeight: "800", fontSize: 12 },
  fileMeta: { color: "#64748B", fontSize: 10, marginTop: 4 },
  primary: { backgroundColor: "#0B6E99", padding: 15, alignItems: "center", borderRadius: 11, marginTop: 12 },
  primaryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  disabled: { opacity: 0.45 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", padding: 12, borderRadius: 9, marginTop: 12, fontSize: 12 },
  review: { marginTop: 24 },
  sectionTitle: { color: "#142B3A", fontSize: 18, fontWeight: "900" },
  school: { color: "#64748B", fontSize: 11, marginTop: 4 },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  stat: { flexGrow: 1, minWidth: "22%", backgroundColor: "#FFFFFF", borderRadius: 10, padding: 10 },
  statValue: { color: "#0B6E99", fontSize: 19, fontWeight: "900" },
  statLabel: { color: "#64748B", fontSize: 9, marginTop: 3 },
  note: { color: "#64748B", fontSize: 11, lineHeight: 17, marginTop: 10 },
  mappingCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 11, padding: 12, marginTop: 14 },
  mappingTitle: { color: "#1E293B", fontSize: 13, fontWeight: "900" },
  mappingRow: { marginTop: 10 },
  mappingLabel: { color: "#475569", fontSize: 10, fontWeight: "800" },
  mappingChoices: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 5 },
  mappingChoice: { color: "#64748B", backgroundColor: "#F1F5F9", borderRadius: 6, paddingHorizontal: 7, paddingVertical: 5, fontSize: 9 },
  mappingChoiceActive: { color: "#075985", backgroundColor: "#DFF2FA", fontWeight: "900" },
  remapButton: { backgroundColor: "#E4F4FA", borderRadius: 8, padding: 10, alignItems: "center", marginTop: 12 },
  remapText: { color: "#075985", fontSize: 10, fontWeight: "900" },
  rowInput: { backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 7, padding: 8, marginTop: 6, color: "#1E293B", fontSize: 11 },
  row: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 11, padding: 12, marginTop: 9 },
  rowTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  rowName: { color: "#1E293B", fontSize: 12, fontWeight: "900", flex: 1 },
  status: { fontSize: 9, fontWeight: "900" },
  good: { color: "#047857" },
  warn: { color: "#B45309" },
  detail: { color: "#64748B", fontSize: 10, marginTop: 5 },
  warning: { color: "#B45309", fontSize: 10, lineHeight: 15, marginTop: 5 },
  result: { marginTop: 22, backgroundColor: "#FFFFFF", borderRadius: 12, padding: 14 },
  resultText: { color: "#047857", fontSize: 13, fontWeight: "800", marginTop: 8 },
});
