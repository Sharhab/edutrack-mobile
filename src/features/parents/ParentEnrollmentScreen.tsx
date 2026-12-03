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
import { sessionStorage } from "@/services/session";

type StudentOption = { _id: string; firstName?: string; lastName?: string; admissionNumber?: string };

export function ParentEnrollmentScreen() {
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [selectedStudents, setSelectedStudents] = useState<string[]>([]);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [occupation, setOccupation] = useState("");
  const [relationship, setRelationship] = useState("Parent");
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadStudents = useCallback(async () => {
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      setStudents(await apiRequest<StudentOption[]>("/students", { token }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load students.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadStudents(); }, [loadStudents]);

  function toggleStudent(id: string) {
    setSelectedStudents((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id]
    );
  }

  async function createParent() {
    setError("");
    setSuccess("");
    if (firstName.trim().length < 2 || lastName.trim().length < 2) {
      setError("Enter the parent's first and last name.");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Set a temporary password with at least 6 characters.");
      return;
    }

    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest("/parents", {
        method: "POST",
        token,
        body: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          password,
          occupation: occupation.trim(),
          address: address.trim(),
          relationshipToStudent: relationship.trim(),
          studentIds: selectedStudents,
        },
      });
      setSuccess("Parent account created and linked to the selected students. Share the temporary password securely with the parent.");
      setFirstName("");
      setLastName("");
      setEmail("");
      setPhone("");
      setPassword("");
      setOccupation("");
      setAddress("");
      setRelationship("Parent");
      setSelectedStudents([]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create parent account.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.brand}>EduTrack</Text>
      <Text style={styles.title}>Add parent or guardian</Text>
      <Text style={styles.subtitle}>Create a parent login and connect the children they are authorized to view.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!success && <Text style={styles.success}>{success}</Text>}

      <Text style={styles.label}>First name *</Text>
      <TextInput value={firstName} onChangeText={setFirstName} style={styles.input} placeholder="First name" />
      <Text style={styles.label}>Last name *</Text>
      <TextInput value={lastName} onChangeText={setLastName} style={styles.input} placeholder="Last name" />
      <Text style={styles.label}>Email address *</Text>
      <TextInput value={email} onChangeText={setEmail} style={styles.input} keyboardType="email-address" autoCapitalize="none" placeholder="parent@example.com" />
      <Text style={styles.label}>Temporary password *</Text>
      <TextInput value={password} onChangeText={setPassword} style={styles.input} secureTextEntry autoCapitalize="none" placeholder="At least 6 characters" />
      <Text style={styles.label}>Phone</Text>
      <TextInput value={phone} onChangeText={setPhone} style={styles.input} keyboardType="phone-pad" placeholder="Phone number" />
      <Text style={styles.label}>Relationship to student</Text>
      <TextInput value={relationship} onChangeText={setRelationship} style={styles.input} placeholder="Parent, guardian…" />
      <Text style={styles.label}>Occupation</Text>
      <TextInput value={occupation} onChangeText={setOccupation} style={styles.input} placeholder="Occupation" />
      <Text style={styles.label}>Address</Text>
      <TextInput value={address} onChangeText={setAddress} style={[styles.input, styles.multiline]} multiline placeholder="Residential address" />

      <Text style={styles.label}>Link students (optional)</Text>
      {loading ? <ActivityIndicator color="#0B6E99" /> : (
        <View style={styles.studentList}>
          {students.map((student) => {
            const name = [student.firstName, student.lastName].filter(Boolean).join(" ");
            const selected = selectedStudents.includes(student._id);
            return (
              <Pressable key={student._id} onPress={() => toggleStudent(student._id)} style={[styles.student, selected && styles.studentSelected]}>
                <Text style={[styles.studentName, selected && styles.studentNameSelected]}>{name || "Student"}</Text>
                <Text style={styles.studentMeta}>{student.admissionNumber || "No admission number"} · {selected ? "Selected" : "Tap to link"}</Text>
              </Pressable>
            );
          })}
          {!students.length && <Text style={styles.helper}>No student records found yet.</Text>}
        </View>
      )}
      <Pressable disabled={saving || loading} onPress={() => void createParent()} style={[styles.submit, (saving || loading) && styles.disabled]}>
        {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Create parent account</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 20, paddingTop: 54, paddingBottom: 45 },
  brand: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  title: { color: "#142B3A", fontSize: 27, fontWeight: "900", marginTop: 22 },
  subtitle: { color: "#64748B", fontSize: 13, lineHeight: 20, marginTop: 6 },
  label: { color: "#334155", fontSize: 12, fontWeight: "800", marginTop: 17, marginBottom: 7 },
  input: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 13, color: "#1E293B", fontSize: 13 },
  multiline: { minHeight: 80, textAlignVertical: "top" },
  studentList: { gap: 7 },
  student: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 10, padding: 12 },
  studentSelected: { backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  studentName: { color: "#334155", fontSize: 12, fontWeight: "800" },
  studentNameSelected: { color: "#075985" },
  studentMeta: { color: "#64748B", fontSize: 10, marginTop: 4 },
  helper: { color: "#94A3B8", fontSize: 11 },
  submit: { backgroundColor: "#0B6E99", borderRadius: 11, padding: 16, alignItems: "center", marginTop: 24 },
  submitText: { color: "#FFFFFF", fontWeight: "900", fontSize: 14 },
  disabled: { opacity: 0.55 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", borderRadius: 9, padding: 10, marginTop: 14, fontSize: 12 },
  success: { color: "#166534", backgroundColor: "#DCFCE7", borderRadius: 9, padding: 12, marginTop: 14, fontSize: 12, lineHeight: 18 },
});
