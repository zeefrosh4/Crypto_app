# ZEEFROSH registration refresh — staged rollout

This branch is isolated from the current website branch. No live Firebase rules or member records have been changed.

## Changes prepared
- Registration adds a phone number field.
- Username format is 3–20 letters, numbers, or underscores.
- Password minimum is 8 characters; password confirmation remains enforced.
- Username claims use a deterministic lowercase document ID and a Firestore transaction to prevent two new registrations claiming the same name at the same time.
- Login includes Firebase's password-reset email flow.
- Profile records add phoneNumber; passwords are never written to Firestore.

## Required before production
Existing profiles must be checked for duplicate usernames (case-insensitive) and their names pre-populated into username_claims. This backfill is essential: otherwise a new registration could claim a username already used by a legacy account. Do not deploy the revised Firestore rules or publish this branch until that migration is reviewed and completed.

The current profile creation rule intentionally continues to accept the legacy three-field profile shape used by existing accounts; the new phone field is required only for new registrations. (The matching rule update below will be adjusted to preserve that compatibility before deployment.)
