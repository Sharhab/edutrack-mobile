# Mobile authentication lifecycle

The mobile app uses the mobile device-session contract now merged into backend
`main` (integrated through backend PR #15). The contract includes short-lived
access tokens, rotating refresh tokens, server-side device revocation and
first-login password-change enforcement. The backend revision must be deployed
to the target environment before end-to-end mobile login can be validated.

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
network request fails. The Account Security screen lists active devices through
`GET /auth/devices` and revokes a selected device through
`DELETE /auth/devices/:sessionId`. Password changes invalidate the user's
mobile sessions and push registrations. Accounts marked `mustChangePassword`
are routed to the forced password-change screen; the backend blocks other
protected API access until the change is completed.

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

The device-session and first-login enforcement changes are merged into backend
`main`; runtime validation requires that backend revision to be deployed.
Verify login, refresh rotation and replay detection, session revocation, logout,
forced password changes and role isolation for all five roles on both iOS and
Android. A full offline restart test is also required before release.
