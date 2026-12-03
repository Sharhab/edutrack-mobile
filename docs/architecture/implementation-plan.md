# EduTrack Mobile implementation status

Updated: 3 December 2026

This plan covers the native Android and iOS app for all five EduTrack roles. The web app and existing API remain the system of record. Mobile changes are developed on reviewable GitHub branches and must preserve school tenant isolation.

## Implemented in the mobile branch

### Foundation and authentication
- Expo + React Native + TypeScript + Expo Router for Android and iOS.
- Role-aware navigation for super admin, school admin, teacher, student and parent.
- Secure access/refresh token storage, persistent device identity, refresh rotation client, single-flight refresh and logout.
- Device session management API integration and account-scoped offline data partitioning.
- Backend dependency: Sharhab/edutrack PR #4 must be reviewed, merged and deployed before end-to-end mobile login is validated.

### Offline and attendance
- SQLite local cache and account-scoped sync outbox.
- Offline attendance draft creation and reconnect-triggered synchronization while the app is active.
- Conflict/failed draft visibility and explicit local discard for conflict/failed records.
- GPS permission, location services and geofence-aware attendance UX where configured.
- Backend idempotent sync dependency must be reviewed and deployed before production auto-sync is enabled.

### School administration
- Student and teacher enrollment, editing, deletion and password reset.
- Student CSV paste, preview and bulk import. A native file-picker import flow remains a possible enhancement.
- Student missing-login generation and printable/shareable student login slips.
- Parent account creation, editing, deletion, student linking, password reset and printable/shareable parent login slips.
- Teacher login credential slips and WhatsApp delivery.
- Class create/edit/delete and class-teacher assignment.
- Subject administration and class-specific subject assignment.
- Academic session and term creation, date editing and current-period selection.
- School-defined grading scales and student psychomotor/affective trait assessments.
- School profile, color branding, logo, principal signature and school stamp uploads.
- School announcements.
- School fee plans, class assignment, invoice views, manual payments, payment history and receipt PDF sharing.

### Teaching, learning and platform administration
- Teacher/student/parent dashboards and role-based feature routes.
- Results, report-card views, timetable, attendance, CBT and school communication modules.
- CBT exam creation and safe draft editing, exam result overview, submitted-attempt answer review, audited manual score adjustment and result synchronization.
- Parent invoices and payments, receipt PDF sharing and Paystack return deep-link verification screen.
- Super-admin tenant access/plan controls, subscription management and payment records.
- Push notification registration and notification tap routing.

### Release configuration
- EAS development, preview and production profiles.
- Android/iOS identifiers, app scheme and runtime permission declarations.
- Store readiness checklist in docs/release/store-readiness.md.

## Remaining implementation gaps

These items need additional API support or product decisions before they can be considered complete:

1. **CBT draft editing and manual score adjustment:** mobile UI is implemented and depends on backend PRs #10 and #12 being reviewed, merged and deployed.
2. **Academic calendar events/holidays:** the API currently exposes academic session and term dates, not a full event calendar.
3. **Parent password reset:** mobile workflow is implemented and depends on backend PR #11 being reviewed, merged and deployed. The same PR enforces first-login password changes for temporary student, teacher and parent credentials.
4. **File-based CSV selection:** mobile currently supports paste-from-spreadsheet CSV with preview and bulk-upsert; a native file picker can be added if required.
5. **Accessibility and localization review:** screen-reader labels, font scaling, Hausa/English localization and RTL layout require a dedicated pass.
6. **Payment callback verification:** the app route is implemented, but the custom-scheme redirect must be verified with Paystack on physical Android and iOS devices.
7. **Receipt reconciliation:** PDF receipt sharing is implemented from server-confirmed receipt data; reconciliation and refund workflows still need full API parity review.

## Mandatory validation before release

No production readiness is claimed until all of the following are completed:

- Run TypeScript, lint and Expo production builds.
- Merge and deploy backend mobile-session and idempotent offline-sync changes.
- Test all five roles on physical Android and iOS devices.
- Test refresh rotation, replay detection, revoked devices, logout and account switching.
- Test offline attendance, reconnect sync, conflict review and account partitioning.
- Test school tenant isolation and all CRUD/financial/CBT workflows.
- Verify Paystack callback, receipts, PDF sharing, push notification routing and permissions.
- Complete App Store privacy labels, Google Play Data safety, signing and store metadata.

See docs/release/store-readiness.md for the release checklist.
