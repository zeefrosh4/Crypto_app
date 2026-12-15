# ZFH isolated username reservation — database plan

Status: **DESIGN ONLY — NOT DEPLOYED OR CONNECTED**.

This plan applies only to the separate Firebase project `zfh-mining-test-32782` and the preview branch `zfh-email-verification-preview`. It does not authorize or change the production Firebase project.

## Current safe state

The test project's current Firestore rules deny every client read and write. Keep those rules in place until the trusted server endpoint is deployed and tested. The matching `firestore.rules` file in this branch is a reviewed copy of that deny-by-default policy.

## Data model

Use one server-managed collection:

- `usernameClaims/{normalizedUsername}`
  - `uid`: Firebase Auth UID that owns the normalized username
  - `createdAt`: server timestamp for the first successful claim
  - `updatedAt`: server timestamp for a later rename/reclaim by the same UID

Username normalization: trim whitespace and lowercase before validation and lookup.
Validation: 3–20 characters; first character a letter; remaining characters letters, digits, or underscore.

Do not put email addresses, passwords, wallet balances, Telegram identifiers, or other member data in username claim documents.

## Access model

- Browser clients: no direct read or write access to `usernameClaims`.
- Trusted Cloudflare Worker: verifies the Firebase ID token, derives the UID from the verified token (never trusts a UID supplied in the request body), and uses Firebase Admin credentials held only as Cloudflare secrets.
- Worker claims and renames names with a Firestore transaction. A different UID already owning a name is rejected. The same UID may keep or rename its own name.
- The transaction must check the target claim and the caller's current claim before writing. On rename, it must create/update the new claim and delete the old claim atomically, and update the caller's authoritative username pointer in the same transaction. It must never delete a claim owned by another UID.
- The Worker must rate-limit attempts and return generic, safe error responses.

## Firestore client rules

All client access remains denied. The Admin SDK used by the trusted Worker operates under server credentials and is not governed by client Firestore rules.

```firestore
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    match /usernameClaims/{normalizedUsername} {
      allow read, write: if false;
    }

    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

## Important app integration gap

The current member app still saves usernames only in Firebase Auth `displayName`; that is not a unique reservation. Registration also writes a `users/{uid}` wallet/profile document and referral data, and the rest of the app reads multiple collections. Therefore, these deny-all rules intentionally mean the full member dashboard is not yet functional against this new test database. Do not loosen all rules to make the dashboard appear to work.

Before testing a full signup flow, the preview must be changed so username registration calls the Worker and does not proceed as a successful registration if the claim fails. The Worker must also be deployed with test-project credentials and strict origin checks. Existing Telegram Worker integration is separate and is not yet verified against test-project ID tokens.

## Explicitly out of scope

- No production Firebase rules, accounts, wallet documents, or records.
- No production username migration or automatic claim of existing display names.
- No admin access or admin UID copied from production.
- No browser-side service-account keys or privileged credentials.
- No deployment or publication of these rules from this documentation change.
