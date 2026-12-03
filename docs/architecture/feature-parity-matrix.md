# EduTrack Mobile feature parity matrix

The mobile app is designed to carry the operational workflows of the existing EduTrack web system onto Android and iOS. The API remains authoritative for authorization, tenant scope, financial state and academic results.

| Role | Mobile workflows |
|---|---|
| Super Admin | Tenant directory and access controls, plan/status management, subscription management, manual subscription payment records, school administrator listing and password reset with printable/WhatsApp credential delivery, account security |
| School Admin | Dashboard, student/teacher/parent CRUD, student CSV paste/import, student and staff credentials, parent-to-student linking, class CRUD, Form Master assignment/reassignment, subject administration, academic sessions/terms and date management, grading scales, trait assessments, school branding/assets, announcements, fees/invoices/manual payments/receipts, CBT exam creation/edit/publish/close, attempt review, audited score adjustment and result synchronization |
| Teacher | Dashboard, class/subject context, attendance with GPS and offline drafts, reconnect synchronization and conflict review, timetable, results, trait assessments, CBT exam access and account security |
| Student | Admission-number/password login, mandatory temporary-password change, timetable, attendance, results, term and cumulative report cards, CBT exams and account security |
| Parent | Linked children, attendance/results/report cards, fee invoices, Paystack checkout and payment return, receipt PDF sharing, password reset and account security |

## Public school registration\n\n- New-school registration, school portal slug, administrator account, optional school logo and brand color.\n- 7-day free-trial activation or paid plan checkout with Paystack.\n- Deep-link payment return and server-side transaction verification.\n\n## Cross-cutting capabilities

- Android and iOS support using Expo + React Native.
- SecureStore access/refresh tokens and device-session revocation.
- Role-aware routing and tenant-isolated API requests.
- SQLite reference-data cache and account/school partitioned offline storage.
- Offline attendance outbox, idempotent sync contract and conflict review.
- Push notification registration, inbox and tap routing.
- PDF generation/sharing for report cards, receipts and login slips.
- Deep-link routing for Paystack payment returns.
- School-specific brand colors, logo, principal signature and stamp.

## Backend dependencies

The mobile screens are implemented against the API contracts in backend draft PRs #4–#12. Those PRs must be reviewed, merged and deployed before complete end-to-end testing. The app PR must remain draft until the dependencies and mobile builds are validated.

## Known scope boundaries

- Public marketing and SEO pages remain web-first; school registration and subscription onboarding are available in the native app.
- A full events/holiday calendar requires an API beyond the current academic session/term date model.
- Mobile CSV currently accepts pasted CSV text with preview; direct file selection can be added separately.
- Paystack custom-scheme return behavior must be verified on physical devices.
