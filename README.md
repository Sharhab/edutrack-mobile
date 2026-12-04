# EduTrack Mobile

Public React Native application for EduTrack, targeting Android and iOS.

## Architecture

- Expo + React Native + TypeScript
- Expo Router for role-aware navigation
- Existing EduTrack API and MongoDB remain the backend of record
- Offline-first local cache and queued, idempotent sync
- Secure token storage; no credentials or production secrets in source control

## Supported roles

- Super Admin
- School Administrator
- Teacher
- Student
- Parent

## Project structure

```
app/                    Expo Router routes and layouts
src/api/                API client, endpoints, DTOs
src/features/           Role and domain feature modules
src/database/           SQLite schema, migrations, repositories
src/hooks/              Shared React hooks
src/services/           Auth, sync, notifications, device services
src/stores/             Small client-side state stores
src/theme/              Design tokens and theme
src/types/              Shared application types
src/utils/              Pure utilities and validation helpers
assets/                 App icons, splash and static assets
```

## Security and tenant isolation

The API remains authoritative for identity, permissions and school tenancy. The app must never use a client-provided `schoolId` to authorize data access. Requests use the authenticated session; the backend derives tenant scope from the verified user. Local data must be partitioned by account and school, and cleared on logout or account switch.

## Offline policy

Previously fetched, non-sensitive operational data may be cached with expiry. Drafts and supported teacher attendance actions may be queued with unique operation IDs and synchronized when online. Payment processing, CBT final submission, authentication and GPS clock-in/out remain online until the backend explicitly supports safe offline semantics. The server revalidates every queued operation.

## Development

The native app implementation is being delivered in reviewable GitHub PRs. The main mobile implementation is tracked in [PR #1](https://github.com/Sharhab/edutrack-mobile/pull/1) and remains a draft until backend dependencies and Android/iOS validation are complete.

- [Role-based feature parity matrix](docs/architecture/feature-parity-matrix.md)
- [Implementation status and remaining gaps](docs/architecture/implementation-plan.md)
- [Android/iOS store readiness checklist](docs/release/store-readiness.md)
- [Mobile authentication lifecycle](docs/authentication/mobile-session-lifecycle.md)
