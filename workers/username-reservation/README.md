# ZFH username reservation Worker (isolated test)

**Source prepared only. Not deployed, not connected to the member app, and not production-ready until the required secrets and origin are configured.**

This Worker is intended only for Firebase project `zfh-mining-test-32782`.

## Endpoint

- `GET /health`: non-sensitive readiness response.
- `POST /api/username/reserve`: accepts `{ "username": "..." }` and a Firebase ID token in `Authorization: Bearer ...`.

The caller UID is obtained by validating the ID token with the Firebase Identity Toolkit lookup API. A UID supplied by the browser is never trusted. Email verification is required.

## Required Worker secrets / variables

Set these in the Worker settings, not in source control:

- `FIREBASE_PROJECT_ID` = `zfh-mining-test-32782` (non-secret variable)
- `FIREBASE_API_KEY` = the web API key from the isolated test Firebase app (secret or encrypted variable)
- `FIREBASE_SERVICE_ACCOUNT_JSON` = complete service-account JSON created for the isolated test project (secret; never paste into chat or commit)
- `ALLOWED_ORIGINS` = exact preview origin(s), comma-separated, with no wildcard. Do not add the production domain.

The service account must belong to the test Firebase project only and have the minimum Firestore permissions needed. Never use a production service account.

## Firestore documents

- `usernameClaims/{lowercaseUsername}`: `uid`, `createdAt`, `updatedAt`.
- `usernameOwners/{firebaseUid}`: `username`, `updatedAt`.

No email, password, wallet, or Telegram data is stored in these records.

The endpoint uses Firestore REST transactions. A rename creates the new claim, updates the caller's owner pointer, and removes the old claim only when the old claim is confirmed to belong to the same UID. A different UID already holding the target name is rejected. Transaction conflicts are retried.

## Security and rollout notes

- Keep Firestore client rules deny-all. The Worker uses server OAuth credentials and Admin REST operations.
- Keep the service account private key only in the Worker secret store.
- Configure Cloudflare rate limiting for `POST /api/username/reserve` before public testing.
- Restrict CORS to exact test preview origins. CORS is not authentication; Firebase token verification is still required.
- The Worker is not yet wired into `index.html`. Do not tell users that username uniqueness is active until app integration and end-to-end tests pass.
- The existing app writes member wallet/profile records and referrals directly from the browser; those operations will remain blocked by the current deny-all test rules. Do not broaden rules globally to make the dashboard work.
- Existing Telegram activation uses a different Worker and is not covered by this service.
- Never deploy to production or use production credentials for this Worker.

## Before deployment

1. Create a service account in the isolated Firebase project and enable only the required Firestore access.
2. Add the four settings above in the Cloudflare Worker secret/variable UI.
3. Deploy this Worker to a separate test Worker name.
4. Test invalid token, unverified email, invalid name, duplicate name, case-insensitive duplicate, same-user rename, simultaneous claims, and retry behavior.
5. Only then connect the preview signup/profile UI to this endpoint.
