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
- Class create/edit/delete, class-teacher assignment and Form Master assignment/reassignment with history.
- Teacher Form Master portal with assigned classes and authenticated student-roster access.
- Subject administration and class-specific subject assignment.
- Academic session and term creation, date editing and current-period selection.
- School-defined grading scales and student psychomotor/affective trait assessments.
- School profile, color branding, logo, principal signature and school stamp uploads.
- Public school onboarding with 7-day trial, paid subscription checkout, logo upload and Paystack payment-return verification.
- School announcements.
- School fee plans, class assignment, invoice views, manual payments, payment history and receipt PDF sharing.

### Teaching, learning and platform administration
- Teacher/student/parent dashboards and role-based feature routes.
- Results, report-card views, timetable, attendance, CBT and school communication modules.
- Teacher AI lesson-note generation, review, saved-note listing and read-only saved-note viewing.
- CBT exam creation and safe draft editing, exam result overview, submitted-attempt answer review, audited manual score adjustment and result synchronization.
- Parent invoices and payments, receipt PDF sharing and Paystack return deep-link verification screen.
- Super-admin tenant access/plan controls, subscription management, payment records and school-admin password reset with printable/WhatsApp credential delivery.
- Push notification registration and notification tap routing.

### Release configuration
- EAS development, preview and production profiles.
- Android/iOS identifiers, app scheme and runtime permission declarations.
- Store readiness checklist in docs/release/store-readiness.md.

## Optional enhancements and backend dependencies

These are not blockers to the core web-feature parity, but should be considered before or after the first public release:

1. **Academic calendar events and holidays:** current mobile support covers session and term date administration, matching the API currently available. A full event calendar requires a new backend model and endpoints.
2. **File-based CSV selection:** mobile currently supports paste-from-spreadsheet CSV with preview and bulk-upsert. A native file picker can be added if users need direct file selection.
3. **Accessibility and localization polish:** complete screen-reader labels, dynamic font scaling, Hausa/English localization and RTL layout in a dedicated pass.
4. **Paystack callback verification:** the app route and custom scheme are implemented, but the redirect must be verified with Paystack on physical Android and iOS devices.
5. **Receipt reconciliation/refunds:** receipt PDF sharing uses server-confirmed receipt data. Reconciliation and refund workflows require API support and product requirements.
6. **Backend dependencies:** CBT draft editing, audited score adjustment, mobile sessions, offline sync, report cards, push notifications, academic context and parent password reset and school onboarding profile fields are implemented in the mobile client and depend on backend PRs #4–#13 being reviewed, merged and deployed.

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
