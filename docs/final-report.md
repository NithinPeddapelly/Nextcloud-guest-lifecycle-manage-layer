# Nextcloud Guest Lifecycle Manager: Final Report

SOC11103, Group 18.

## Summary

Nextcloud can create guest accounts and share files with them, but it has no way to say who is responsible for a guest, when their access should end, or whether they are still needed. This project adds that as a separate governance layer. It keeps ownership, expiry, review status and an audit history in its own PostgreSQL database, reads identity and login activity from Nextcloud's OCS API, and applies a revocation back in Nextcloud by disabling the guest's account. The gap is real: it is an open request in the Nextcloud project (nextcloud/server#61398), and `docs/related-work.md` compares it with what other platforms offer.

## What was built

- **Backend** (Node.js 20, Express, PostgreSQL 16). Endpoints to register a guest for tracking, list guests with live Nextcloud data, record a review decision (renew, keep, revoke) and read a guest's history. Every endpoint needs an admin bearer token, compared in constant time, and refuses all requests if no token is configured.
- **Scheduled jobs**, hourly and in process. The expiry job flags guests whose access ends within a warning window and marks guests past their date as expired. The inactivity job flags guests whose last Nextcloud login is older than a threshold, and guests who never logged in once they have been registered longer than that threshold. A job never overlaps with its previous run, and a guest reviewed recently is not flagged again straight away.
- **Revocation in Nextcloud.** Revoke calls Nextcloud's disable endpoint first. The database only records the revoke if that succeeds, so the dashboard never shows a guest as revoked while they can still sign in. The account is disabled, not deleted.
- **Dashboard** (React and Vite). A summary of active, in-review, expired and revoked guests; a searchable, filterable table; a review queue that shows why each guest was flagged; a guest page with the full history; a confirmation dialog for revoke; and a form to register a guest. It uses system fonts, light and dark themes, and no UI library.
- **Operations.** Docker Compose runs the database and backend, the backend shuts down cleanly, `/health` checks the database, CORS is limited to configured origins, and the guest list is paginated.

## Testing

- **Unit tests.** 21 backend tests (`npm test`) cover authentication, input validation, transactions and rollback, duplicate registration, both scheduled jobs including failure isolation and idempotency, the Nextcloud client's timeout handling, and revoke (Nextcloud called first, nothing written when it refuses, 404 for an unknown guest, rollback when the database fails after a successful disable). The new revoke tests were checked by removing the disable call: three of them then fail.
- **Real database.** The same HTTP flow the dashboard uses (sign in, register, list, page, renew, keep, revoke, history) was run against a real PostgreSQL 16 loaded with the project schema. The two jobs were run against it as well, with seven guests covering every case, and a second run changed nothing.
- **Real Nextcloud.** Against a local Nextcloud (version 35.0.1) with the Guests app and a test guest:
  - `lastLogin` was confirmed to change from 0 to a real timestamp after a real login.
  - Disable and enable were tested directly: each returned 200, the guest's `enabled` flag flipped, disabling twice also returned 200, an unknown user returned 400, and a request without credentials returned 401.
  - A revoke made through the backend turned the guest's `enabled` flag to false and wrote the history. With a wrong Nextcloud password the revoke returned 502 and the database was left unchanged.
  - Both jobs were run on the real guest: a login 17 days old was flagged with a 10-day threshold and left alone at 365 days, an approaching expiry was flagged, a past expiry was marked expired, and a rerun added nothing.
- **End to end on the real stack.** One walkthrough of the demo scenario against the real database and the real Nextcloud test guest: the registered guest was read back with live details, the inactivity job flagged it with a reason, it was renewed, revoked (Nextcloud then reported the account disabled) and restored, and the history held every step with actor, time and reason. The Nextcloud ID stored for this guest is its email address, and Nextcloud accepted that for both the lookup and the disable call.
- **Dashboard.** Clicked through in Chrome against a seeded stack: sign in, summary counts, search, status filter, the review queue with a real flag reason, renew (disabled until a date is chosen), keep, revoke with the confirmation dialog, the register dialog, the guest page, and paging with 210 guests. The check was done in the dark appearance.
- **Dependencies.** `npm audit` reports no vulnerabilities in the frontend and no high-severity ones in the backend. Two moderate findings remain in the backend through the development-only `nodemon`.

## Results against the success criteria

1. *A guest created in Nextcloud appears with an owner and expiry.* Met. Registering stores the owner, purpose and expiry, and the guest is read back with live Nextcloud details.
2. *After the guest logs in, the dashboard shows the new last login.* Met. The value is read from Nextcloud on each listing.
3. *A guest past the inactivity threshold or near expiry is flagged.* Met, on the real test guest.
4. *The owner renews or revokes, and revoke removes access in Nextcloud.* Met for renew and for revoke, which disables the account.
5. *The history shows every step with who, what, when and why.* Met. Each state change writes a history row with the actor, action, time and reason.

## Limitations

- **Authentication is a single shared admin token.** There are no individual accounts, so every action is recorded as `admin`. The `owner` field is free text and is not checked against a Nextcloud user.
- **Disable is not shown to end a live session, and shares are untouched.** Disabling was confirmed through the user's `enabled` flag only. I did not test whether a guest who is already signed in is cut off, or what happens to their shares.
- **No restore action.** A revoked guest can be re-enabled in Nextcloud directly, but the product has no restore step. Renew, keep and revoke are the only decisions.
- **Guests deleted in Nextcloud.** If a guest is removed in Nextcloud directly, the dashboard flags the lookup as failed and revoke returns an error, since there is nothing to disable. Orphan detection is out of scope.
- **Registration does not verify the guest exists in Nextcloud.** A wrong ID is accepted and shows up as a failed lookup.
- **Inactivity means no login.** File activity is not tracked.
- **Scale.** The dashboard loads up to 200 guests per page, and the summary counts cover the loaded page. Each listing makes one Nextcloud request per guest, five at a time.
- **Not done.** Rate limiting, request size limits, structured logging, email or in-app notifications, share-level expiry sync and report export. The dashboard was checked visually in the dark appearance only, and without a screen reader.

## Future work

Individual user accounts and roles with the owner tied to a Nextcloud user, notifications to owners before expiry, syncing expiry to Nextcloud shares, a restore action, and a cross-guest activity feed.
