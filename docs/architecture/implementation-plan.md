# Mobile implementation plan

EduTrack Mobile targets Android and iOS, supports all five account roles, and treats offline access as a core requirement. The app reuses the existing EduTrack API; MongoDB remains server-only.

## Delivery sequence and current progress

1. **Foundation and authentication**
   - [x] Expo Router foundation, typed roles and secure token storage.
   - [x] Login flows for school admin, teacher, student, parent and super admin.
   - [x] Access-token refresh, single-flight refresh and device-session API integration.
   - [x] Persistent device identity and offline profile restoration.
   - [x] Device-session management and password-change UI.
   - [ ] Backend mobile-session PR #4 reviewed, merged and deployed.
   - [ ] TypeScript and native runtime verification.

2. **Role dashboards and navigation**
   - [x] Shared role dashboard loader and account-scoped offline cache.
   - [x] Connect all five dashboard/profile API endpoints.
   - [x] Notification inbox with mark-read actions and offline cache.
   - [x] School admin student/teacher/class directory and role-protected routes.
   - [x] Super admin tenant list, school monitoring, subscription controls and school-admin password resets.
   - [x] Student enrollment, parent/guardian linking and student profile editing.
   - [x] Teacher creation, class assignment and teacher profile editing.
   - [x] School-admin Form Master assignments, teacher reassignment history and teacher class-roster portal.
   - [x] Parent account creation, student linking and parent profile editing.
   - [x] Student login-account generation, password reset, printable PDF slips and WhatsApp sharing.
   - [x] Class and subject creation/editing with class-specific subject access.
   - [x] Parent/teacher credential PDF and WhatsApp delivery, school profile/logo/settings and expanded tenant controls.

3. **Offline foundation**
   - [x] SQLite database bootstrap and versioned schema migration.
   - [x] Account/school partitioning and expiring resource cache.
   - [x] Attendance-register draft outbox with unique operation IDs.
   - [x] Client sync worker with retry, conflict and completion states.
   - [x] Manual teacher-triggered synchronization of saved attendance registers.
   - [ ] Backend idempotent mobile-sync PR #7 reviewed, merged and deployed.
   - [x] Connectivity-triggered attendance draft synchronization while the app is active.
   - [x] Conflict/failed draft review and account-scoped local discard action.
   - [ ] Backend idempotent mobile-sync PR #7 reviewed, merged and deployed.
   - [x] Clear account cache and credentials on logout/account switch.

4. **Attendance and device capabilities**
   - [x] Teacher class and student roster loading.
   - [x] Class attendance register with present/absent/late marking.
   - [x] Local attendance draft queue and manual sync action.
   - [x] GPS permission and geofence UX for configured teacher clock-in/out.
   - [x] School admin configuration for GPS point, geofence radius, hours, grace period and working days.
   - [x] GPS clock-in/out remains online; never queue location-based attendance.

5. **Academics**
   - [x] Teacher, student and parent timetable viewing.
   - [x] Student and parent results viewing with offline cache.
   - [x] Teacher result entry using the school-configured dynamic assessment scheme.
   - [x] School admin result generation, publishing and locking controls.
   - [x] Student and parent term report-card viewing.
   - [x] Cumulative annual report viewing and A4 PDF export/share.
   - [x] School-defined grading-scale administration.
   - [x] Trait-assessment administration for school admins and assigned class teachers.
   - [x] Class and subject management, academic session/term setup and school grading-scale configuration.
   - [ ] Full attendance trait/skill assessment and school calendar management.

6. **Finance**
   - [x] Parent current-term fee overview and child balances.
   - [x] School admin finance summary.
   - [x] Secure parent invoice listing, Paystack checkout handoff and online verification flow.
   - [x] School admin fee-plan creation, class assignment, invoice generation and manual payment recording.
   - [x] Super-admin subscription creation/editing and manual payment records.
   - [x] Implement Paystack return route, callback URL and online parent fee collection flow.\n   - [ ] Validate provider redirects, deep-link recovery and payment reconciliation on physical devices.
   - [x] Fee plan creation, class assignment, invoice listing and manual payment recording.
   - [x] Parent and school-admin receipt PDF generation, print and share.\n   - [ ] Validate receipt ownership, reconciliation and print/share behavior on physical devices.
   - [x] Super-admin subscription create/edit, manual payment records and tenant access/plan controls.
   - [x] Configure the `edutrack://payment-return` callback contract and return screen.
   - Payment processing remains online and is never placed in the offline outbox.

7. **Students, staff and school administration**
   - [x] School directory for students, teachers, parents and classes, with edit/delete actions.
   - [x] Student enrollment/editing and mobile CSV paste, preview and bulk import.
   - [x] Student account generation, password reset, printable/shareable login slips and teacher password reset.
   - [x] Teacher and parent creation/editing, class assignment and parent-to-student linking.
   - [x] Academic periods, school profile and branding, logo/signature/stamp upload and school announcements management.
   - [ ] Sensitive operations require server-side authorization and audit logging.

8. **CBT, communications and release**
   - [x] Student CBT exam listing, attempt start/resume, answer saving and online final submission.
   - [x] School admin exam list and publish/close controls.
   - [x] School admin CBT exam creation and detailed submitted-attempt review.
   - [x] CBT draft exam editing (requires backend PR #10).
   - [x] Audited manual CBT score adjustment with mandatory reason (requires backend PR #12).
   - [x] Expo push registration/unregistration controls and notification inbox integration.
   - [x] Push tap routing to the authenticated role inbox.
   - [ ] Delivery receipt handling.
   - [ ] Accessibility, localization, offline conflict UX and performance review.
   - [x] Configure EAS development, preview and production build profiles.\n   - [ ] Complete privacy review, physical-device builds and store readiness.

## Existing API contracts used

- Dashboards: /dashboard/school-admin, /dashboard/teacher, /parent/dashboard, /super-admin/dashboard.
- Student profile and academic context: /student-portal/me, /student-portal/academic-context (backend PR #5).
- Teacher attendance: /teacher/portal, /teacher/classes/:classId/students, /teacher/attendance.
- Offline sync: /mobile-sync/operations (backend PR #7).
- Timetables: /teacher/timetable, /student/timetable, /parent/timetable.
- Results: /results/student/:studentId and /results/teacher/results/context.
- CBT: /cbt/exams and student attempt endpoints.
- Notifications: /notifications.
- Parent finance: /parent/dashboard.
- School admin finance: /dashboard/school-admin/finance.
- Super admin tenants: /super-admin/tenants.
- Device sessions: /auth/devices and /auth/devices/:sessionId.

Exact DTOs must be inspected before each new module is wired. Do not assume that similarly named web screens use identical payloads.

## Backend prerequisites

- Mobile refresh-token rotation and per-device session revocation (backend PR #4).
- Student read-only academic context (backend PR #5).
- Parent invoice ownership checks before payment initiation/verification (backend PR #6).
- Idempotent attendance sync (backend PR #7).
- Push notification token registration and cleanup (backend PR #9).
- Capability/version endpoint and explicit conflict responses.
- Audit logging for sensitive administrative operations.

## Guardrails

- Reuse the existing API; never connect the mobile app directly to MongoDB.
- Derive school tenancy from the verified access token on the server.
- Backend role checks remain mandatory; hiding UI routes is not authorization.
- Partition cached data and outbox work by account and school.
- Do not queue Paystack transactions, CBT final submission or GPS clock-in/out.
- Mark cached data as potentially stale; the server remains authoritative.
- All PRs remain drafts until integration, security, TypeScript and device tests pass.
