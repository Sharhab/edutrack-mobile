# Mobile implementation plan

1. **Foundation and authentication** — pin the Expo SDK and dependencies; configure typed routes, environment validation, secure token storage, role-aware sign-in and session restoration. Add backend refresh-token/device-session support before production token lifecycle.
2. **Role dashboards and school operations** — build dashboards for super admin, school admin, teacher, student and parent using existing API contracts.
3. **Offline foundation** — SQLite migrations, account/school partitioning, cache expiry, draft persistence, an operation outbox, retries, conflict handling and server-side idempotency.
4. **Attendance and device capabilities** — teacher attendance, GPS permissions/geofence UX, online clock-in/out, and supported offline attendance queue with server revalidation.
5. **Academics and finance** — classes, timetable, results, report cards, fees, invoices and payment handoff. Payment processing remains online.
6. **Exams, notifications and release** — CBT with online final submission, push-token registration, accessibility, EAS build profiles, privacy review and store readiness.

## Backend prerequisites

- Refresh-token rotation and per-device session revocation
- Push notification token registration and cleanup
- Idempotent offline sync endpoint and server-side operation deduplication
- Explicit conflict responses and capability/version endpoint
- Audit logging for sensitive administrative operations

## Guardrails

- Reuse the existing API; never connect the mobile app directly to MongoDB.
- Derive school tenancy from the verified access token on the server.
- Backend role checks remain mandatory; hiding UI routes is not authorization.
- Partition and clear local cache on logout/account switch.
- Do not queue Paystack transactions, CBT final submission or GPS clock-in/out for offline execution.
