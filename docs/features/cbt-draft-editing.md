# Mobile CBT draft editing

School administrators can open a draft exam from CBT management and edit its
title, instructions, class, subject, academic period, assessment component,
schedule, shuffle settings and question set.

The editor uses two backend endpoints introduced in
`Sharhab/edutrack` PR #10:

- `GET /cbt/exams/:examId/edit` loads the full draft, including answer keys.
- `PUT /cbt/exams/:examId` validates and saves the updated draft.

Answer keys are not exposed by the ordinary exam-list endpoint or to students.
The backend permits editing only when the exam is still a draft and no student
attempt exists. The app relies on those server-side checks and displays the
server's rejection message if an exam becomes ineligible for editing.

Backend PR #10 must be merged and deployed before this feature can be tested
end-to-end.
