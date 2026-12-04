# Super Admin school monitoring

The mobile monitoring screen calls `GET /super-admin/school-monitoring` and
shows each tenant's active and total student counts, subscription/access status,
school-admin activity and last admin login. The backend defines an active admin
as an enabled school administrator who logged in within the previous seven
days.

From a tenant's monitoring card, the Super Admin can open the administrator
management screen to reset a school-admin password using the existing
school-scoped reset endpoint.
