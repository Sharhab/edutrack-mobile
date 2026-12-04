import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type ClassRow = { _id: string; name: string };
type StudentImportRow = {
  admissionNumber: string; firstName: string; middleName: string; lastName: string;
  gender: "male" | "female"; dateOfBirth: string; classId: string;
  entryType: "new" | "transfer" | "promotion" | "reentry";
  phone: string; status: "active" | "inactive" | "suspended" | "graduated";
};
type ReviewRow = { rowNumber: number; student: StudentImportRow; issues: string[] };

const SAMPLE = "First Name\tMiddle Name\tLast Name\tAdmission No\tGender\tDate of Birth\tClass\tEntry\tPhone\tStatus\nAmina\t\tYusuf\tSTU001\tFemale\t12/04/2015\tPrimary 1\tNew\t08012345678\tActive\nAbdullahi\tMusa\tIbrahim\tSTU002\tMale\t2014-08-20\tPrimary 2\tTransfer\t08012345679\tActive";
const EMPTY: StudentImportRow = { admissionNumber: "", firstName: "", middleName: "", lastName: "", gender: "male", dateOfBirth: "", classId: "", entryType: "new", phone: "", status: "active" };

function normalizeHeader(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]/g, "");
}
const ALIASES: Record<string, keyof StudentImportRow> = {
  firstname: "firstName", givenname: "firstName", first: "firstName", studentfirstname: "firstName",
  middlename: "middleName", middle: "middleName", othername: "middleName",
  lastname: "lastName", surname: "lastName", familyname: "lastName", studentlastname: "lastName",
  admissionno: "admissionNumber", admissionnumber: "admissionNumber", admissionid: "admissionNumber", studentid: "admissionNumber", admno: "admissionNumber",
  gender: "gender", sex: "gender", dob: "dateOfBirth", dateofbirth: "dateOfBirth", birthdate: "dateOfBirth",
  class: "classId", classname: "classId", classnameid: "classId", classid: "classId",
  entry: "entryType", entrytype: "entryType", admissiontype: "entryType",
  phone: "phone", mobile: "phone", phonenumber: "phone", contact: "phone",
  status: "status", studentstatus: "status",
};

function splitDelimited(source: string): string[][] {
  const firstLine = source.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = firstLine.includes("\t") ? "\t" : firstLine.includes(";") && !firstLine.includes(",") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) { row.push(field.trim()); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(field.trim()); field = "";
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  if (quoted) throw new Error("The pasted data contains an unclosed quoted field.");
  return rows;
}

function normalizeDate(value: string) {
  const v = value.trim();
  if (!v) return "";
  const iso = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const local = v.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  const parts = iso ? [Number(iso[1]), Number(iso[2]), Number(iso[3])] : local ? [Number(local[3]), Number(local[2]), Number(local[1])] : null;
  if (!parts) return "";
  const [year, month, day] = parts;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` : "";
}

function parseStudents(source: string, classes: ClassRow[]): ReviewRow[] {
  const matrix = splitDelimited(source);
  if (matrix.length < 2) throw new Error("Paste the spreadsheet header and at least one student record.");
  const headerIndex = matrix.slice(0, 10).findIndex((cells) => {
    const keys = cells.map(normalizeHeader);
    return keys.some((key) => ["firstname", "givenname", "first", "studentfirstname"].includes(key))
      && keys.some((key) => ["lastname", "surname", "familyname", "studentlastname"].includes(key));
  });
  if (headerIndex < 0) throw new Error("Could not detect the header row. Include First Name and Last Name headings.");
  const headers = matrix[headerIndex].map((header) => ALIASES[normalizeHeader(header)]);
  const classMatches = new Map<string, ClassRow[]>();
  classes.forEach((item) => {
    const key = normalizeHeader(item.name);
    classMatches.set(key, [...(classMatches.get(key) ?? []), item]);
  });
  const seen = new Set<string>();
  return matrix.slice(headerIndex + 1).filter((cells) => cells.some(Boolean)).map((cells, index) => {
    const raw: Record<string, string> = {};
    headers.forEach((field, column) => { if (field) raw[field] = cells[column] ?? ""; });
    const student: StudentImportRow = { ...EMPTY };
    student.firstName = (raw.firstName ?? "").trim();
    student.middleName = (raw.middleName ?? "").trim();
    student.lastName = (raw.lastName ?? "").trim();
    student.admissionNumber = (raw.admissionNumber ?? "").trim();
    const gender = (raw.gender ?? "male").trim().toLowerCase();
    student.gender = ["female", "f", "girl"].includes(gender) ? "female" : "male";
    const rawDate = (raw.dateOfBirth ?? "").trim();
    student.dateOfBirth = normalizeDate(rawDate);
    const rawClass = (raw.classId ?? "").trim();
    const match = classes.find((item) => item._id === rawClass) ?? classMatches.get(normalizeHeader(rawClass))?.[0];
    student.classId = match?._id ?? "";
    const entry = (raw.entryType ?? "new").trim().toLowerCase().replace(/[\s-]/g, "");
    student.entryType = (["transfer", "promotion", "reentry"].includes(entry) ? entry : "new") as StudentImportRow["entryType"];
    student.phone = (raw.phone ?? "").trim();
    const status = (raw.status ?? "active").trim().toLowerCase();
    student.status = (["inactive", "suspended", "graduated"].includes(status) ? status : "active") as StudentImportRow["status"];
    const issues: string[] = [];
    if (!student.admissionNumber) issues.push("Admission number is required");
    if (student.firstName.length < 2) issues.push("First name is required");
    if (student.lastName.length < 2) issues.push("Last name is required");
    if (!rawClass) issues.push("Class is required");
    else if (!match) issues.push(`Class “${rawClass}” does not match a school class`);
    else if ((classMatches.get(normalizeHeader(rawClass))?.length ?? 1) > 1) issues.push("Class name is ambiguous; choose the class manually");
    if (rawDate && !student.dateOfBirth) issues.push("Date of birth is invalid; use YYYY-MM-DD or DD/MM/YYYY");
    if (student.admissionNumber) {
      const key = student.admissionNumber.toLowerCase();
      if (seen.has(key)) issues.push("Duplicate admission number in this import");
      seen.add(key);
    }
    return { rowNumber: headerIndex + index + 2, student, issues };
  });
}

export function StudentCsvImportScreen() {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [csv, setCsv] = useState("");
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      setClasses(await apiRequest<ClassRow[]>("/classes", { token }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load school classes."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const validRows = useMemo(() => rows.filter((row) => row.issues.length === 0), [rows]);
  const invalidCount = rows.length - validRows.length;
  const updateStudent = (index: number, patch: Partial<StudentImportRow>) => {
    setRows((current) => {
      const changed = current.map((item, i) => i === index ? { ...item, student: { ...item.student, ...patch } } : item);
      const admissions = new Set<string>();
      return changed.map((item) => {
        const student = item.student;
        const issues: string[] = [];
        if (!student.admissionNumber.trim()) issues.push("Admission number is required");
        if (student.firstName.trim().length < 2) issues.push("First name is required");
        if (student.lastName.trim().length < 2) issues.push("Last name is required");
        if (!student.classId) issues.push("Select a valid school class");
        if (student.dateOfBirth && !normalizeDate(student.dateOfBirth)) issues.push("Date of birth is invalid; use YYYY-MM-DD or DD/MM/YYYY");
        const key = student.admissionNumber.trim().toLowerCase();
        if (key && admissions.has(key)) issues.push("Duplicate admission number in this import");
        if (key) admissions.add(key);
        return { ...item, issues };
      });
    });
  };
  const validate = () => {
    setError(""); setMessage("");
    try {
      const next = parseStudents(csv, classes);
      setRows(next);
      setMessage(`Detected ${next.length} student record(s). ${next.filter((item) => !item.issues.length).length} ready to import; ${next.filter((item) => item.issues.length).length} need attention.`);
    } catch (cause) { setRows([]); setError(cause instanceof Error ? cause.message : "Unable to read the pasted data."); }
  };
  const importRows = async () => {
    if (!validRows.length) { setError("Correct at least one row before importing."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const result = await apiRequest<{ created?: number; updated?: number; failed?: number; results?: Array<{ action?: string; error?: string }> }>("/students/bulk-upsert", {
        method: "POST", token,
        body: { students: validRows.map(({ student }) => ({
          admissionNumber: student.admissionNumber, firstName: student.firstName,
          middleName: student.middleName || undefined, lastName: student.lastName,
          gender: student.gender, dateOfBirth: student.dateOfBirth || undefined,
          classId: student.classId, entryType: student.entryType, phone: student.phone || undefined,
          status: student.status,
        })) },
      });
      const failed = result.failed ?? result.results?.filter((item) => item.action === "failed").length ?? 0;
      setMessage(`Import finished. Created: ${result.created ?? 0} · Updated: ${result.updated ?? 0} · Failed: ${failed}. Login credentials are not displayed here; use the secure student-credentials workflow to deliver them.`);
      setRows([]); setCsv("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Student import failed."); }
    finally { setSaving(false); }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Smart student import</Text>
      <Text style={styles.subtitle}>Paste copied Excel rows or CSV. EduTrack recognizes common column names, matches classes, checks duplicates and validates each row before saving.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.success}>{message}</Text>}
      {loading ? <ActivityIndicator color="#0B6E99" style={{ marginTop: 30 }} /> : (
        <>
          <View style={styles.help}>
            <Text style={styles.helpTitle}>Recognized columns</Text>
            <Text style={styles.helpText}>First Name / Given Name · Middle Name · Last Name / Surname · Admission No / Student ID · Gender / Sex · DOB · Class / Class Name · Entry · Phone · Status</Text>
            <Text style={styles.helpText}>Class names must match classes already configured for this school. Dates accept YYYY-MM-DD or DD/MM/YYYY.</Text>
          </View>
          <View style={styles.actions}>
            <Pressable onPress={() => { setCsv(SAMPLE); setRows([]); setError(""); }} style={styles.sample}><Text style={styles.sampleText}>Load sample spreadsheet</Text></Pressable>
            <Pressable onPress={() => { setCsv(""); setRows([]); setMessage(""); setError(""); }} style={styles.clear}><Text style={styles.clearText}>Clear</Text></Pressable>
          </View>
          <Text style={styles.label}>Paste spreadsheet data</Text>
          <TextInput value={csv} onChangeText={(value) => { setCsv(value); setRows([]); }} style={styles.csvInput} multiline autoCapitalize="none" placeholder={SAMPLE} />
          <Pressable disabled={!csv.trim()} onPress={validate} style={[styles.previewButton, !csv.trim() && styles.disabled]}><Text style={styles.previewText}>Analyze & preview records</Text></Pressable>
          {!!rows.length && (
            <>
              <Text style={styles.sectionTitle}>Import review · {rows.length} records</Text>
              <View style={styles.stats}>
                <View style={styles.stat}><Text style={styles.statNumber}>{validRows.length}</Text><Text style={styles.statLabel}>Ready</Text></View>
                <View style={styles.stat}><Text style={[styles.statNumber, { color: "#B45309" }]}>{invalidCount}</Text><Text style={styles.statLabel}>Needs attention</Text></View>
              </View>
              {rows.map((item, index) => (
                <View key={item.rowNumber} style={styles.row}>
                  <View style={styles.rowHeader}><Text style={styles.studentName}>Row {item.rowNumber} · {item.student.firstName || "Unnamed"} {item.student.lastName}</Text><Text style={[styles.rowStatus, item.issues.length ? styles.rowInvalid : styles.rowValid]}>{item.issues.length ? "Review" : "Ready"}</Text></View>
                  <TextInput value={item.student.admissionNumber} onChangeText={(value) => updateStudent(index, { admissionNumber: value })} style={styles.field} placeholder="Admission number" />
                  <View style={styles.twoCols}>
                    <TextInput value={item.student.firstName} onChangeText={(value) => updateStudent(index, { firstName: value })} style={[styles.field, styles.half]} placeholder="First name" />
                    <TextInput value={item.student.lastName} onChangeText={(value) => updateStudent(index, { lastName: value })} style={[styles.field, styles.half]} placeholder="Last name" />
                  </View>
                  <Text style={styles.label}>Class</Text>
                  <View style={styles.chips}>{classes.map((schoolClass) => <Pressable key={schoolClass._id} onPress={() => updateStudent(index, { classId: schoolClass._id })}><Text style={[styles.chip, item.student.classId === schoolClass._id && styles.chipActive]}>{schoolClass.name}</Text></Pressable>)}</View>
                  <View style={styles.twoCols}>
                    <TextInput value={item.student.dateOfBirth} onChangeText={(value) => updateStudent(index, { dateOfBirth: value })} style={[styles.field, styles.half]} placeholder="DOB YYYY-MM-DD" />
                    <TextInput value={item.student.phone} onChangeText={(value) => updateStudent(index, { phone: value })} style={[styles.field, styles.half]} placeholder="Phone" keyboardType="phone-pad" />
                  </View>
                  {item.issues.map((issue) => <Text key={issue} style={styles.issue}>• {issue}</Text>)}
                </View>
              ))}
              <Pressable disabled={saving || !validRows.length} onPress={() => void importRows()} style={[styles.submit, (saving || !validRows.length) && styles.disabled]}>{saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Import {validRows.length} ready students</Text>}</Pressable>
              <Text style={styles.note}>Only rows marked Ready will be submitted. Rows needing attention stay out of the import until corrected and revalidated.</Text>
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
  help: { backgroundColor: "#E8F4F8", borderRadius: 11, padding: 13, marginTop: 18 },
  helpTitle: { color: "#075985", fontSize: 12, fontWeight: "900" },
  helpText: { color: "#376477", fontSize: 10, lineHeight: 16, marginTop: 5 },
  actions: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 14 },
  sample: { paddingVertical: 9 },
  sampleText: { color: "#0B6E99", fontSize: 11, fontWeight: "900" },
  clear: { padding: 9 },
  clearText: { color: "#64748B", fontSize: 11, fontWeight: "800" },
  label: { color: "#334155", fontSize: 11, fontWeight: "800", marginTop: 10, marginBottom: 6 },
  csvInput: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, minHeight: 180, padding: 12, color: "#1E293B", fontSize: 12, textAlignVertical: "top" },
  previewButton: { backgroundColor: "#DFF2FA", borderRadius: 10, padding: 14, alignItems: "center", marginTop: 10 },
  previewText: { color: "#075985", fontWeight: "900", fontSize: 12 },
  disabled: { opacity: 0.45 },
  sectionTitle: { color: "#1E293B", fontSize: 16, fontWeight: "900", marginTop: 22, marginBottom: 8 },
  stats: { flexDirection: "row", gap: 10, marginBottom: 8 },
  stat: { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 10, padding: 12 },
  statNumber: { color: "#047857", fontSize: 22, fontWeight: "900" },
  statLabel: { color: "#64748B", fontSize: 10, marginTop: 2 },
  row: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 12, marginTop: 9 },
  rowHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 },
  studentName: { color: "#1E293B", fontSize: 12, fontWeight: "900", flex: 1 },
  rowStatus: { fontSize: 10, fontWeight: "900" },
  rowInvalid: { color: "#B45309" },
  rowValid: { color: "#047857" },
  field: { backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#D9E2EC", borderRadius: 8, padding: 9, color: "#1E293B", fontSize: 11, marginTop: 6 },
  twoCols: { flexDirection: "row", gap: 7 },
  half: { flex: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { color: "#475569", backgroundColor: "#F8FAFC", borderColor: "#D7E2EA", borderWidth: 1, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7, fontSize: 10, fontWeight: "700" },
  chipActive: { color: "#075985", backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  issue: { color: "#B45309", fontSize: 10, marginTop: 5 },
  submit: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 18 },
  submitText: { color: "#FFFFFF", fontWeight: "900" },
  note: { color: "#64748B", fontSize: 10, lineHeight: 15, marginTop: 8 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
});
