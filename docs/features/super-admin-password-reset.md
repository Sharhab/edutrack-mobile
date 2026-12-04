# Super administrator school-admin password reset

The Super Admin school list opens a school-specific administrator management
screen using:

- `GET /super-admin/tenants/:schoolId/admins`
- `POST /super-admin/tenants/:schoolId/admins/:adminId/reset-password`

The backend restricts both endpoints to the super-admin role and verifies that
the administrator belongs to the selected school. A reset creates a temporary
password that is returned once. The mobile app offers secure handoff through
WhatsApp or a printable PDF slip.

Backend mobile sessions are invalidated after password changes by comparing the
device-session creation time with the user's `passwordChangedAt` timestamp.
That also covers resets performed by a super administrator against another
user's account.
