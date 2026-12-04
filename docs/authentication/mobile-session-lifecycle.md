# Mobile authentication lifecycle

The mobile app uses the mobile device-session contract added by the API branch
`feature/mobile-device-sessions` (backend PR #4). This app branch depends on
that API change being merged and deployed before mobile login can complete.

## Login

All API requests from the native app include:

- `X-Client-Type: mobile`
- `X-Device-Id`: stable installation identifier stored in SecureStore
- `X-Device-Name`: device name/model when available
- `X-Device-Platform`: `ios` or `android`

Students use `POST /auth/student-login` with school slug, admission number,
and password. Other roles use `POST /auth/login`. The API returns an access
token, refresh token, and authenticated user.

## Credential storage and refresh

- Access and refresh tokens are stored in Expo SecureStore.
- The device identifier is stored separately and is not an authentication secret.
- Access-token refresh uses `POST /auth/refresh` with `{ refreshToken }`.
- Concurrent 401 responses share one in-flight refresh request so the rotating
  refresh token is not accidentally submitted multiple times.
- A successful refresh replaces both stored tokens before the original request
  is retried once.
- A definitive refresh rejection clears both tokens and notifies the auth
  context. A temporary network error does not erase credentials.

## Logout and device management

Logout calls `POST /auth/logout` and clears local credentials even if the
network request fails. The auth service also exposes functions for
`GET /auth/devices` and `DELETE /auth/devices/:sessionId`; device-management
screens can be added in a later step.

## Tenant and role security

The API remains authoritative for role permissions and school tenancy. The
mobile client does not send a trusted school ID for authorization. School
context is derived from the authenticated account by the backend.

## Offline behavior

Tokens remain in SecureStore during temporary network loss. Authentication,
token refresh, and other server-authoritative actions still require a network
connection. Cached operational data and queued offline work remain separate
from credentials and must continue to be partitioned by account and school.

## Dependency and validation

This implementation must be integrated with backend PR #4 before runtime
validation. Verify login, refresh rotation, session revocation, logout, and
role isolation for all five roles on both iOS and Android. A full offline
restart test is also required before release.
