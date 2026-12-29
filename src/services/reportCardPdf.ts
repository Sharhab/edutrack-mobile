import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

type SchoolBranding = {
  schoolName?: string;
  email?: string;
  phone?: string;
  address?: string;
  principalName?: string;
  motto?: string;
  logoUrl?: string;
  themeColor?: string;
  brandColors?: { primary?: string };
  principalSignature?: string;
  schoolStamp?: string;
};

type TermReport = {
  student: { firstName: string; middleName?: string; lastName: string; admissionNumber: string; className?: string; gender?: string; photo?: string };
  session: { name: string };
  term: { name: string; startDate?: string | null; endDate?: string | null; nextTermResumptionDate?: string | null };
  results: Array<{ subjectName: string; ca1?: number | null; ca2?: number | null; assignment?: number | null; exam?: number | null; total?: number | null; grade?: string; remark?: string }>;
  summary: { averageScore: number | null; positionLabel?: string; position?: number | null; subjectsCount: number; subjectsOffered?: number; totalScore?: number | null; classAverage?: number | null; highestInClass?: number | null; lowestInClass?: number | null; rankedStudents?: number };
  attendance?: { total?: number; present?: number; absent?: number; late?: number; percentage?: number };
  comments?: { classTeacher?: string; principal?: string };
  gradingScale?: Array<{ grade: string; minScore: number; maxScore: number; remark: string }>;
  traitAssessment?: {
    psychomotor?: Array<{ traitKey: string; traitName: string; rating: number }>;
    affective?: Array<{ traitKey: string; traitName: string; rating: number }>;
    teacherComment?: string;
  } | null;
};

type AnnualReport = {
  student: TermReport["student"];
  session: { name: string };
  terms: Array<{ _id: string; name: string }>;
  subjects: Array<{
    subjectName: string;
    average: number | null;
    cumulativeGrade?: string;
    cumulativeRemark?: string;
    terms: Record<string, { score: number | null }>;
  }>;
  summary: { averageScore: number | null; grade?: string; remark?: string; positionLabel?: string; position?: number | null; subjectsCount?: number };
  attendance?: { total?: number; present?: number; absent?: number; late?: number; percentage?: number };
};

const MAX_SUBJECTS = 23;

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeColor(value?: string) {
  return value && /^#[0-9a-f]{3,8}$/i.test(value) ? value : "#06b6d4";
}

function subjectName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleUpperCase("en");
}

function formatDate(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  }).format(date);
}

function brandingHeader(
  title: string,
  student: TermReport["student"],
  sessionName: string,
  termName: string,
  branding?: SchoolBranding,
) {
  const color = safeColor(branding?.brandColors?.primary || branding?.themeColor);
  const studentName = [student.firstName, student.middleName, student.lastName]
    .filter(Boolean).join(" ");
  return `
    <header class="header ${student.photo ? "has-passport" : "no-passport"}" style="background:${color}">
      <div class="brand-copy">
        <div class="school-name">${escapeHtml(branding?.schoolName || "School")}</div>
        ${branding?.address ? `<div class="contact">${escapeHtml(branding.address)}</div>` : ""}
        ${branding?.phone || branding?.email ? `<div class="contact">${[branding.phone, branding.email].filter(Boolean).map(escapeHtml).join(" · ")}</div>` : ""}
        ${branding?.motto ? `<div class="motto">${escapeHtml(branding.motto)}</div>` : ""}
        <div class="report-title">${escapeHtml(title)}</div>
        <div class="period">${escapeHtml(sessionName)} · ${escapeHtml(termName)}</div>
      </div>
      ${branding?.logoUrl ? `<img class="logo" src="${escapeHtml(branding.logoUrl)}" alt="School logo" />` : ""}${student.photo ? `<img class="passport" src="${escapeHtml(student.photo)}" alt="Student passport" />` : ""}
    </header>
    <section class="student">
      <div><label>Student name</label><strong>${escapeHtml(studentName)}</strong></div>
      <div><label>Admission no.</label><strong>${escapeHtml(student.admissionNumber)}</strong></div>
      <div><label>Class</label><strong>${escapeHtml(student.className || "—")}</strong></div>
      <div><label>Gender</label><strong>${escapeHtml(student.gender || "—")}</strong></div><div><label>Session</label><strong>${escapeHtml(sessionName)}</strong></div><div><label>Term</label><strong>${escapeHtml(termName)}</strong></div>
    </section>
  `;
}

function approvalFooter(branding?: SchoolBranding, principalComment?: string) {
  return `
    <section class="approval">
      <div class="sign-block">
        ${branding?.principalSignature ? `<img class="signature" src="${escapeHtml(branding.principalSignature)}" alt="Principal signature" />` : '<div class="signature-space"></div>'}
        <div class="sign-line"></div>
        <strong>${escapeHtml(branding?.principalName || "Principal")}</strong>
      </div>
      <div class="stamp-block">
        ${branding?.schoolStamp ? `<img class="stamp" src="${escapeHtml(branding.schoolStamp)}" alt="School stamp" />` : '<div class="stamp-space"></div>'}
        <div class="sign-line"></div>
        <strong>School stamp</strong>
      </div>
      <div class="sign-block">
        <div class="signature-space"></div>
        <div class="sign-line"></div>
        <strong>Parent / Guardian</strong>
      </div>
    </section>
    ${principalComment ? `<div class="principal-comment"><b>Principal's comment:</b> ${escapeHtml(principalComment)}</div>` : ""}
    <footer>Generated by EduTrack · Official school records remain authoritative</footer>
  `;
}

function baseHtml(title: string, student: TermReport["student"], sessionName: string, termName: string, body: string, branding?: SchoolBranding, principalComment?: string) {
  const color = safeColor(branding?.brandColors?.primary || branding?.themeColor);
  return `<!doctype html>
<html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  @page { size: A4 portrait; margin: 7mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; font-family: Arial, sans-serif; color: #172B3A; }
  body { font-size: 7px; }
  .page { width: 100%; min-height: 0; height: auto; max-height: none; overflow: visible; page-break-after: avoid; break-after: avoid-page; }
  .header { min-height: 31mm; padding: 3mm; color: #fff; position: relative; text-align: center; border-radius: 0; }
  .brand-copy { width: 100%; }
  .school-name { font-size: 16px; font-weight: 800; text-transform: uppercase; letter-spacing: .4px; }
  .contact { font-size: 7px; margin-top: 2px; }
  .motto { font-size: 7px; font-style: italic; margin-top: 2px; }
  .report-title { font-size: 10px; font-weight: 800; margin-top: 4px; text-transform: uppercase; }
  .period { font-size: 8px; margin-top: 2px; }
  .logo { position: absolute; top: 4mm; left: 4mm; width: 22mm; height: 22mm; object-fit: contain; background: #fff; padding: 1mm; } .passport { position:absolute; top:3mm; right:4mm; width:22mm; height:25mm; object-fit:cover; } .header.no-passport { padding-left:3mm; padding-right:3mm; }
  .student { display: grid; grid-template-columns: 2.2fr 1.15fr .85fr .75fr 1.05fr 1.05fr; border: 1px solid #D7E2E8; margin: 3mm 0; min-height: 14mm; }
  .student > div { padding: 2mm; border-right: 1px solid #D7E2E8; }
  .student > div:last-child { border-right: 0; }
  label { display: block; color: #64748B; font-size: 6px; text-transform: uppercase; margin-bottom: 1mm; }
  .student strong { font-size: 8px; }
  h2 { color: ${color}; font-size: 8px; margin: 2.5mm 0 1mm; text-transform: uppercase; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th { background: ${color}; color: #fff; font-size: 6.5px; }
  th, td { border: 1px solid #D6E0E6; padding: 1.15mm 1mm; font-size: 6.4px; overflow-wrap: anywhere; }
  th:nth-child(1), td:nth-child(1) { width: 5%; text-align: center; }
  th:nth-child(2), td:nth-child(2) { width: 25%; text-align: left; }
  th:nth-child(3), td:nth-child(3), th:nth-child(4), td:nth-child(4) { width: 7%; }
  th:nth-child(5), td:nth-child(5) { width: 10%; }
  th:nth-child(6), td:nth-child(6) { width: 9%; }
  th:nth-child(7), td:nth-child(7) { width: 9%; }
  th:nth-child(8), td:nth-child(8) { width: 8%; }
  th:nth-child(9), td:nth-child(9) { width: 20%; text-align: left; }
  .summary { display: grid; grid-template-columns: repeat(5, 1fr); gap: 1.5mm; margin: 1.5mm 0 2mm; }
  .performance { border: 1px solid #D6E0E6; margin: 1.5mm 0 2mm; padding: 1.5mm 2mm; display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 1mm 3mm; }
  .performance-item { display: grid; grid-template-columns: minmax(0,24mm) minmax(0,1fr) 8mm; align-items: center; gap: 1mm; font-size: 5.8px; min-width: 0; }
  .performance-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .performance-track { height: 2mm; background: #e2e8f0; border-radius: 2mm; overflow: hidden; }
  .performance-fill { height: 100%; background: ${color}; }
  .performance-score { text-align: right; font-weight: 700; }
  .metric { border: 1px solid #D6E0E6; padding: 1.5mm; text-align: center; min-height: 10mm; }
  .metric strong { display: block; color: ${color}; font-size: 10px; margin-bottom: 1mm; }
  .metric span { color: #64748B; font-size: 6px; }
  .lower { display: grid; grid-template-columns: 1fr 1.2fr; gap: 2mm; margin-top: 2mm; }
  .panel { border: 1px solid #D6E0E6; padding: 2mm; min-height: 16mm; line-height: 1.5; font-size: 6.5px; }
  .comments { display: grid; grid-template-columns: 1fr 1fr; gap: 2mm; margin-top: 2mm; }
  .approval { display: grid; grid-template-columns: minmax(0,1fr) 22mm minmax(0,1fr); gap: 4mm; align-items: end; margin-top: 2mm; min-height: 18mm; }
  .sign-block, .stamp-block { text-align: center; position: relative; height: 19mm; }
  .signature, .stamp { max-width: 38mm; max-height: 11mm; object-fit: contain; display: block; margin: 0 auto 1mm; }
  .signature-space, .stamp-space { height: 11mm; }
  .sign-line { border-top: 1px solid #64748B; margin-top: 1mm; }
  .approval strong { display: block; font-size: 7px; margin-top: 1mm; }
  .principal-comment { margin-top: 2mm; font-size: 6.5px; }
  .notes { margin-top: 1.5mm; font-size: 6px; color: #475569; }
  footer { margin-top: 2mm; border-top: 1px solid #D6E0E6; padding-top: 1mm; text-align: center; color: #8293A0; font-size: 5.5px; }
  .omitted { font-size: 6px; color: #64748B; margin-top: 1mm; }
</style></head><body><main class="page">
  ${brandingHeader(title, student, sessionName, termName, branding)}
  ${body}
  ${approvalFooter(branding, principalComment)}
</main></body></html>`;
}

async function printAndShare(html: string, title: string) {
  const file = await Print.printToFileAsync({ html });
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this device.");
  await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: title });
}

export async function shareTermReportCardPdf(report: TermReport, branding?: SchoolBranding) {
  const visibleResults = report.results.slice(0, MAX_SUBJECTS);
  const rows = visibleResults.map((item, index) => `
    <tr>
      <td>${index + 1}</td><td>${escapeHtml(subjectName(item.subjectName))}</td>
      <td>${escapeHtml(item.ca1 ?? "—")}</td><td>${escapeHtml(item.ca2 ?? "—")}</td>
      <td>${escapeHtml(item.assignment ?? "—")}</td><td>${escapeHtml(item.exam ?? "—")}</td>
      <td>${escapeHtml(item.total ?? "—")}</td><td>${escapeHtml(item.grade || "—")}</td><td>${escapeHtml(item.remark || "—")}</td>
    </tr>`).join("");
  const performanceBars = visibleResults.map((item) => {
    const raw = item.total;
    const numeric = typeof raw === "number" && Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : null;
    return `<div class="performance-item"><span class="performance-name">${escapeHtml(subjectName(item.subjectName))}</span><span class="performance-track"><span class="performance-fill" style="display:block;width:${numeric ?? 0}%"></span></span><span class="performance-score">${numeric === null ? "—" : `${numeric}%`}</span></div>`;
  }).join("");
  const gradingScale = report.gradingScale?.length
    ? `<div class="notes"><b>Grading scale:</b> ${[...report.gradingScale].sort((a,b)=>a.minScore-b.minScore).map((band)=>`${escapeHtml(band.grade)} ${escapeHtml(band.minScore)}–${escapeHtml(band.maxScore)} (${escapeHtml(band.remark)})`).join(" · ")}</div>`
    : "";
  const traits = report.traitAssessment
    ? `<div class="notes"><b>Development:</b> ${report.traitAssessment.psychomotor?.length ? `<b>Psychomotor:</b> ${report.traitAssessment.psychomotor.map((trait)=>`${escapeHtml(trait.traitName || trait.traitKey)}: ${escapeHtml(trait.rating)}/5`).join(" · ")}` : ""} ${report.traitAssessment.affective?.length ? `<b>Affective:</b> ${report.traitAssessment.affective.map((trait)=>`${escapeHtml(trait.traitName || trait.traitKey)}: ${escapeHtml(trait.rating)}/5`).join(" · ")}` : ""} ${report.traitAssessment.teacherComment ? `<b>Teacher observation:</b> ${escapeHtml(report.traitAssessment.teacherComment)}` : ""}</div>`
    : "";
  const body = `
    <h2>Academic performance</h2>
    <div class="summary">
      <div class="metric"><strong>${escapeHtml(report.summary.averageScore ?? "—")}%</strong><span>Overall average</span></div>
      <div class="metric"><strong>${escapeHtml(report.gradingScale?.find(b => report.summary.averageScore != null && report.summary.averageScore >= b.minScore && report.summary.averageScore <= b.maxScore)?.grade || "—")}</strong><span>Overall grade</span></div>
      <div class="metric"><strong>${escapeHtml(report.summary.positionLabel || report.summary.position || "—")}</strong><span>Class position</span></div>
      <div class="metric"><strong>Pending</strong><span>Promotion status</span></div><div class="metric"><strong>—</strong><span>Previous term</span></div>
    </div>
    <table><thead><tr><th rowspan="2">S/N</th><th rowspan="2">Subject</th><th colspan="3">CA</th><th rowspan="2">Exam</th><th rowspan="2">Total</th><th rowspan="2">Grade</th><th rowspan="2">Remark</th></tr><tr><th>CA1</th><th>CA2</th><th>Assignment</th></tr></thead><tbody>${rows}</tbody></table>
    <h2>Performance analysis</h2><div class="performance">${performanceBars}</div>
    ${report.results.length > MAX_SUBJECTS ? `<div class="omitted">${report.results.length - MAX_SUBJECTS} additional subject(s) not shown on this one-page report.</div>` : ""}
    <div class="notes"><b>Term dates:</b> ${escapeHtml(formatDate(report.term.startDate) || "—")} to ${escapeHtml(formatDate(report.term.endDate) || "—")} · <b>Next term begins:</b> ${escapeHtml(formatDate(report.term.nextTermResumptionDate) || "Not yet announced")}</div><div class="lower">
      <div><h2>Performance summary</h2><div class="panel">Class average: ${escapeHtml(report.summary.classAverage ?? "—")} · Highest: ${escapeHtml(report.summary.highestInClass ?? "—")} · Lowest: ${escapeHtml(report.summary.lowestInClass ?? "—")} · Students ranked: ${escapeHtml(report.summary.rankedStudents ?? "—")}</div></div>
      <div><h2>Attendance</h2><div class="panel">Total days: ${escapeHtml(report.attendance?.total ?? "—")} · Present: ${escapeHtml(report.attendance?.present ?? 0)} · Absent: ${escapeHtml(report.attendance?.absent ?? 0)} · Late: ${escapeHtml(report.attendance?.late ?? 0)} · Attendance: ${escapeHtml(report.attendance?.percentage ?? 0)}%</div></div>
    </div>
    <div class="comments">
      <div><h2>Class teacher's comment</h2><div class="panel">${escapeHtml(report.comments?.classTeacher || "No teacher comment available.")}</div></div>
      <div><h2>Principal's comment</h2><div class="panel">${escapeHtml(report.comments?.principal || "No principal comment available.")}</div></div>
    </div>
    ${gradingScale}${traits}
    ${report.term.nextTermResumptionDate ? `<div class="notes"><b>Next term resumes:</b> ${escapeHtml(formatDate(report.term.nextTermResumptionDate))}</div>` : ""}
  `;
  const html = baseHtml("Term Report Card", report.student, report.session.name, report.term.name, body, branding);
  await printAndShare(html, "Share term report card");
}

export async function shareCumulativeReportCardPdf(report: AnnualReport, branding?: SchoolBranding) {
  const terms = report.terms.slice(0, 3);
  const rows = report.subjects.slice(0, MAX_SUBJECTS).map((subject) => `
    <tr>
      <td>${escapeHtml(subjectName(subject.subjectName))}</td>
      ${terms.map((term) => `<td>${escapeHtml(subject.terms[term._id]?.score ?? "—")}</td>`).join("")}
      <td>${escapeHtml(subject.average ?? "—")}</td><td>${escapeHtml(subject.cumulativeGrade || "—")}</td><td>${escapeHtml(subject.cumulativeRemark || "—")}</td>
    </tr>`).join("");
  const headers = terms.map((term) => `<th>${escapeHtml(term.name)}</th>`).join("");
  const body = `
    <h2>Annual academic performance</h2>
    <div class="summary">
      <div class="metric"><strong>${escapeHtml(report.summary.averageScore ?? "—")}%</strong><span>Annual average</span></div>
      <div class="metric"><strong>${escapeHtml(report.summary.positionLabel || report.summary.position || "—")}</strong><span>Class position</span></div>
      <div class="metric"><strong>${escapeHtml(report.summary.grade || "—")}</strong><span>Grade</span></div>
      <div class="metric"><strong>${escapeHtml(report.summary.subjectsCount ?? report.subjects.length)}</strong><span>Subjects</span></div>
    </div>
    <table><thead><tr><th>Subject</th>${headers}<th>Average</th><th>Grade</th><th>Remark</th></tr></thead><tbody>${rows}</tbody></table>
    ${report.subjects.length > MAX_SUBJECTS ? `<div class="omitted">${report.subjects.length - MAX_SUBJECTS} additional subject(s) not shown on this one-page report.</div>` : ""}
    <div class="lower">
      <div><h2>Annual result</h2><div class="panel">Overall grade: ${escapeHtml(report.summary.grade || "—")} · ${escapeHtml(report.summary.remark || "")}</div></div>
      <div><h2>Attendance</h2><div class="panel">Total days: ${escapeHtml(report.attendance?.total ?? "—")} · Present: ${escapeHtml(report.attendance?.present ?? 0)} · Absent: ${escapeHtml(report.attendance?.absent ?? 0)} · Late: ${escapeHtml(report.attendance?.late ?? 0)} · Attendance: ${escapeHtml(report.attendance?.percentage ?? 0)}%</div></div>
    </div>
  `;
  const html = baseHtml("Cumulative Annual Report", report.student, report.session.name, "Full academic session", body, branding);
  await printAndShare(html, "Share cumulative report card");
}
