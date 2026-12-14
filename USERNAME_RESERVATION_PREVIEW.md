# ZFH username reservation — preview preparation

Status: **NOT CONNECTED / NOT ACTIVE**.

This branch now contains `username-reservation.preview.js`, a standalone preparation module. The public app does not import it. It has no Firebase SDK calls, network requests, or live database writes.

## What is prepared

- Username normalization: trim whitespace and compare in lowercase.
- Validation: 3–20 characters, starts with a letter, then letters, numbers, or underscores.
- In-memory mock registry for local collision and rename tests.
- A reservation-service interface that returns `reservation-disabled` unless a future integration explicitly supplies an adapter and enables it.

The mock is temporary test data only. It is not globally unique across devices, does not persist, and is not production security.

## Required before real activation

1. Create an isolated Firebase project with separate Authentication and Firestore.
2. Confirm the test project is not the existing ZFH project.
3. Design a server-only Cloudflare Worker reservation endpoint. The Worker must use a Firestore transaction to claim a normalized username document, reject a different UID already owning it, and handle a member changing their own username atomically.
4. Keep service-account credentials only in Cloudflare Worker secrets. Never put them in browser code or GitHub.
5. Plan a read-only audit and collision report for existing display names before any migration. Do not automatically overwrite or claim existing names.
6. Test signup, rename, duplicate case variants, simultaneous claims, retry behavior, and rollback in the isolated project.
7. Only after review and explicit approval, plan a separate production migration. No live rules, users, wallets, or records are changed by this preparation.

## Existing application behavior

The current app still saves the username as Firebase Auth `displayName`. That field is not a globally unique username index. Existing registration and profile behavior is intentionally unchanged until isolated testing is available.
