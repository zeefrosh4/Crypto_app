# ZEEFROSH registration refresh — staged rollout

This branch is isolated from the current website branch. No live Firebase rules or member records have been changed.

## Changes prepared
- Registration adds a phone number field.
- Username format is 3–20 letters, numbers, or underscores; stored usernames are normalized to lowercase.
- Password minimum is 8 characters; password confirmation remains enforced.
- Username claims use a deterministic lowercase document ID and a Firestore transaction to prevent two new registrations claiming the same name at the same time.
- Login includes Firebase's password-reset email flow.
- Profile records add phoneNumber; passwords are never written to Firestore.

## Required before production
Existing profiles must be checked for duplicate usernames (case-insensitive) and their names pre-populated into username_claims. This backfill is essential: otherwise a new registration could claim a username already used by a legacy account. Do not deploy the revised Firestore rules or publish this branch until that migration is reviewed and completed.

The proposed profile creation rule continues to accept the legacy three-field profile shape used by existing accounts. New registrations write usernameLower and phoneNumber and must own the matching username_claims record.


## Compatibility and migration gate
- Existing signed-in members with no profile document can still receive the legacy email/username/createdAt profile shape only when their UID is pre-approved in legacy_profile_allowlist.
- New registrations create username_claims/{lowercase username} and a profile containing usernameLower and phoneNumber.
- Before publishing, run an admin-controlled audit/backfill of all existing profile usernames into username_claims. Resolve case-insensitive duplicates first. Never overwrite an existing claim owned by another UID.
- Review Firestore rules in the Firebase Rules Playground and test legacy profile creation, new claim creation, duplicate claim rejection, profile claim ownership, and denied claim edits/deletes.
- The current branch is not production-ready until the migration and rules tests pass.

- Before rollout, populate legacy_profile_allowlist only with verified existing account UIDs that genuinely need the legacy profile-creation path. New accounts must not be added to this list.
