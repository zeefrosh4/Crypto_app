/*
 * ZFH username reservation — PREVIEW PREPARATION ONLY.
 *
 * This module is intentionally not imported by index.html and has no Firebase
 * or network connection. It cannot reserve names in any real database.
 * Real activation must wait for an isolated Firebase project and a reviewed
 * server-side transaction implementation.
 */

export function normalizeUsername(value) {
  return String(value ?? "").trim().toLowerCase();
}

export function isValidUsername(value) {
  return /^[a-z][a-z0-9_]{2,19}$/.test(normalizeUsername(value));
}

/**
 * In-memory test adapter only. Data disappears when the page/process ends.
 * Synchronous Map insertion models the collision rule for local tests; it is
 * not a substitute for a Firestore transaction in production.
 */
export function createMockUsernameRegistry(seed = {}) {
  const owners = new Map(
    Object.entries(seed).map(([name, uid]) => [normalizeUsername(name), String(uid)])
  );

  return {
    async reserve(username, uid) {
      const key = normalizeUsername(username);
      const owner = String(uid ?? "");
      if (!isValidUsername(key)) {
        return { ok: false, code: "invalid-username" };
      }
      if (!owner) return { ok: false, code: "missing-user" };

      const currentOwner = owners.get(key);
      if (currentOwner && currentOwner !== owner) {
        return { ok: false, code: "username-taken" };
      }

      // A user changing names releases their prior mock reservation.
      for (const [existingName, existingOwner] of owners) {
        if (existingOwner === owner && existingName !== key) owners.delete(existingName);
      }
      owners.set(key, owner);
      return { ok: true, username: key };
    },

    ownerOf(username) {
      return owners.get(normalizeUsername(username)) ?? null;
    }
  };
}

/**
 * Real service remains OFF unless a future reviewed integration explicitly
 * supplies an adapter and enables it. No adapter is provided in this branch.
 */
export function createUsernameReservationService({
  enabled = false,
  adapter = null
} = {}) {
  return {
    enabled: Boolean(enabled && adapter),
    async reserve(username, uid) {
      if (!this.enabled) {
        return { ok: false, code: "reservation-disabled" };
      }
      const key = normalizeUsername(username);
      if (!isValidUsername(key)) {
        return { ok: false, code: "invalid-username" };
      }
      return adapter.reserveAtomically(key, String(uid));
    }
  };
}
