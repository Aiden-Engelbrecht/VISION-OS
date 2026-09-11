# Settings — Users UI

## Scope

Added a read-only user directory connected to:

GET /api/businesses/members?limit=10&offset=0

## Behaviour

- Navigation is shown when business context includes users.read.
- Backend permission checks remain authoritative.
- The table displays name, email and active status.
- Pagination supports 10, 25 or 50 users per page.
- Refresh, loading, empty and error states are included.
- Failed requests do not retain the previous member table.
- Leaving the screen cancels its pending request.
- Business identity is checked against the current workspace.

No invitation, role-editing or deactivation controls were added.
The endpoint does not currently return member roles.

## Verification

- Owner can view users: PASS
- Manager can view users: PASS
- Staff navigation is hidden after context reload: PASS
- Revoked permission produces an access error on refresh: PASS
- Only the current business's users appear: PASS
- Refresh and connection-error recovery work: PASS
- Page-size selection works: PASS
- Next/Previous navigation: PASS
- Logout removes the user list: PASS
- Account switching does not show the previous business: PASS
- Narrow-screen layout checked: PASS
- Temporary test role changes restored: DONE
