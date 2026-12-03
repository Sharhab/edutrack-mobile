# Mobile implementation plan

EduTrack Mobile is being built against the existing EduTrack API. Android and iOS are in scope, all five account roles are supported, and offline access is a core requirement.

## Delivery sequence

1. **Foundation and authentication**
   - [x] Expo Router project foundation, typed roles and secure token storage.
   - [x] Mobile login contract for school admin, teacher, student, parent and super admin.
   - [x] Access-token refresh, refresh-token rotation client, single-flight refresh and device session APIs.
   - [x] Persistent device identity and offline profile restoration.
   - [ ] Backend mobile-session PR reviewed, merged and deployed.
   - [ ] TypeScript and native runtime verification.

2. **Role dashboards and navigation**
   - [x] Shared dashboard data loader and account-scoped offline dashboard cache.
   - [x] Connect the five dashboard/profile endpoints to role landing screens.
   - [ ] Build full role navigation and settings/profile screens.
   - [ ] Add device-session management UI and notifications.

3. **Offline foundation**
   - [x] SQLite database bootstrap and schema migration.
   - [x] Account/school partitioning and expiring resource cache.
   - [x] Attendance-register draft outbox with unique operation IDs.
   - [ ] Backend capability/version endpoint and idempotent sync endpoint.
   - [ ] Retry/backoff worker, sync conflict UI, and migration tests.
   - [ ] Clear account data on logout and account switch.

4. **Attendance and device capabilities**
   - [ ] Teacher class and student lists.
   - [ ] Class attendance register, online submission and supported offline draft queue.
   - [ ] GPS permissions and geofence UX for configured clock-in/out workflows.
   - [ ] Keep GPS clock-in/out online; never queue location-based attendance.

5. **Academics**
   - [ ] Classes, subjects and academic-period selection.
   - [ ] Role-aware timetables.
   - [ ] Teacher result context and result entry.
   - [ ] Student/parent results and report-card viewing.
   - [ ] School-defined grading scales and trait assessments.

6. **Finance**
   - [ ] School fee structures, student fee balances, invoices and receipts.
   - [ ] Parent fee summaries and payment history.
   - [ ] Online Paystack payment handoff and verification.
   - [ ] Subscription and tenant billing tools for super admins.
   - Payment processing remains online and is never placed in the offline outbox.

7. **Students, staff and school administration**
   - [ ] Student, parent, teacher and class directories with role-safe create/edit flows.
   - [ ] Enrollment and student login credential management.
   - [ ] School profile, settings, announcements and academic calendar.
   - [ ] Super admin tenant monitoring, control and school-admin password reset.
   - Sensitive operations must be audited and server-authorized.

8. **CBT, communications and release**
   - [ ] Student CBT listing, attempt start, answer saving and online final submission.
   - [ ] Admin exam management and attempt review.
   - [ ] Push notification registration, receipt and cleanup.
   - [ ] Accessibility, localization-ready text, error states and performance.
   - [ ] EAS Android/iOS build profiles, privacy review and store readiness.

## Existing API contracts identified

- Dashboards: `GET /dashboard/school-admin`, `GET /dashboard/teacher`, `GET /parent/dashboard`, `GET /super-admin/dashboard`.
- Student profile: `GET /student-portal/me`.
- Teacher portal: `GET /teacher/portal`, `GET /teacher/classes/:classId/students`, `POST /teacher/attendance`.
- Attendance: `/attendance` (school admin/teacher).
- Timetables: `/teacher/timetable`, `/student/timetable`, `/parent/timetable`.
- Results: `/results` with teacher context, student results and school-admin management routes.
- CBT: `/cbt/exams`.
- Notifications: `/notifications`.
- Parent portal: `/parent/dashboard`, `/parent/children`, child invoices/results/finance.
- Super admin: `/super-admin/dashboard`, `/super-admin/tenants`, tenant monitoring and controls.

The exact request and response DTOs must be inspected before each module is wired; do not assume that similarly named web screens use identical payloads.

## Backend prerequisites

- Mobile refresh-token rotation and per-device session revocation (backend PR #4).
- Push notification token registration and cleanup.
- Idempotent offline sync endpoint and server-side operation deduplication.
- Explicit conflict responses and capability/version endpoint.
- Audit logging for sensitive administrative operations.

## Guardrails

- Reuse the existing API; never connect the mobile app directly to MongoDB.
- Derive school tenancy from the verified access token on the server.
- Backend role checks remain mandatory; hiding UI routes is not authorization.
- Partition cached data and outbox work by account and school.
- Do not queue Paystack transactions, CBT final submission or GPS clock-in/out for offline execution.
- Keep offline data visibly marked as potentially stale; server remains authoritative.
