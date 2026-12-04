# Mobile Form Master workflows

## School administrator

The Form Master assignments screen uses the tenant-scoped
`/form-master-assignments` API to list assignments for an academic session,
assign a teacher to a class, and reassign an existing class Form Master.
The backend enforces one assignment per class/session and retains previous
teacher assignments in the history.

## Teacher

The Form Master portal uses `/form-master-portal/overview` to display classes
assigned to the authenticated teacher for the selected academic session.
Opening a class loads its roster through
`/form-master-portal/classes/:classId/students`.

The backend verifies that the authenticated teacher is the assigned Form
Master before returning the roster. The app does not use client-provided school
or teacher identifiers to grant access.
