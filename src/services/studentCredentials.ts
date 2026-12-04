import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

export type StudentCredential = {
  studentId: string;
  student: string;
  admissionNumber: string;
  credentials: { admissionNumber: string; temporaryPassword: string };
};

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function shareStudentCredentialSlips(credentials: StudentCredential[]) {
  if (!credentials.length) throw new Error("There are no credentials to export.");

  const slips = credentials.map((item) => `
    <section class="slip">
      <h2>EduTrack Student Login</h2>
      <p class="student">${escapeHtml(item.student)}</p>
      <p>Admission number: <strong>${escapeHtml(item.credentials.admissionNumber || item.admissionNumber)}</strong></p>
      <p>Temporary password: <strong>${escapeHtml(item.credentials.temporaryPassword)}</strong></p>
      <p class="note">Keep these credentials private. Change the temporary password after your first sign-in if prompted.</p>
    </section>
  `).join("");

  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: A4; margin: 12mm; }
    body { font-family: Arial, sans-serif; color: #172B3A; }
    .slip { border: 1px solid #0B6E99; border-radius: 10px; padding: 15px; margin-bottom: 12px; page-break-inside: avoid; }
    h2 { color: #0B6E99; font-size: 15px; margin: 0 0 10px; }
    p { font-size: 11px; margin: 7px 0; }
    .student { font-size: 13px; font-weight: bold; }
    .note { color: #64748B; font-size: 9px; margin-top: 12px; }
  </style></head><body>${slips}</body></html>`;

  const file = await Print.printToFileAsync({ html });
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this device.");
  await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: "Share student login slips" });
}

export function buildStudentCredentialMessage(item: StudentCredential) {
  return [
    "EduTrack Student Login",
    `Student: ${item.student}`,
    `Admission number: ${item.credentials.admissionNumber || item.admissionNumber}`,
    `Temporary password: ${item.credentials.temporaryPassword}`,
    "Keep these credentials private.",
  ].join("\n");
}
