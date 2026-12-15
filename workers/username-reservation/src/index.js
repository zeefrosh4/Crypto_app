const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const USERNAME_RE = /^[a-z][a-z0-9_]{2,19}$/;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...headers } });
}
function normalizeUsername(value) {
  return String(value ?? "").trim().toLowerCase();
}
function allowedOrigin(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map(x => x.trim()).filter(Boolean);
  return origin && allowed.includes(origin) ? origin : null;
}
function corsHeaders(origin) {
  return origin ? {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "Authorization, Content-Type",
    "access-control-max-age": "600",
    "vary": "Origin"
  } : {};
}
function b64url(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function pemToArrayBuffer(pem) {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}
async function serviceAccessToken(env) {
  let service;
  try { service = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON || ""); }
  catch { throw new Error("server-not-configured"); }
  if (!service.client_email || !service.private_key || !service.project_id) throw new Error("server-not-configured");
  if (service.project_id !== env.FIREBASE_PROJECT_ID) throw new Error("server-project-mismatch");

  const now = Math.floor(Date.now() / 1000);
  const header = b64url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(new TextEncoder().encode(JSON.stringify({
    iss: service.client_email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  })));
  const unsigned = header + "." + claims;
  const key = await crypto.subtle.importKey(
    "pkcs8", pemToArrayBuffer(service.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const assertion = unsigned + "." + b64url(signature);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion })
  });
  if (!response.ok) throw new Error("google-auth-failed");
  const data = await response.json();
  if (!data.access_token) throw new Error("google-auth-failed");
  return data.access_token;
}
async function verifyFirebaseToken(idToken, env) {
  const response = await fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + encodeURIComponent(env.FIREBASE_API_KEY),
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken }) }
  );
  if (!response.ok) throw new Error("invalid-auth");
  const data = await response.json();
  const user = data.users?.[0];
  if (!user?.localId || user.emailVerified !== true) throw new Error("email-verification-required");
  return user.localId;
}
function docName(projectId, collection, id) {
  return "projects/" + projectId + "/databases/(default)/documents/" + collection + "/" + encodeURIComponent(id);
}
function readString(doc, field) {
  return doc?.fields?.[field]?.stringValue ?? null;
}
async function firestoreRequest(url, token, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 409 || data.error?.status === "ABORTED") throw new Error("transaction-conflict");
    throw new Error("firestore-request-failed");
  }
  return data;
}
async function reserveUsername(username, uid, env, accessToken) {
  const project = env.FIREBASE_PROJECT_ID;
  const base = "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(project) + "/databases/(default)/documents";
  const claimName = docName(project, "usernameClaims", username);
  const ownerName = docName(project, "usernameOwners", uid);

  for (let attempt = 0; attempt < 3; attempt++) {
    const begun = await firestoreRequest(base + ":beginTransaction", accessToken, { options: { readWrite: {} } });
    const transaction = begun.transaction;
    if (!transaction) throw new Error("transaction-start-failed");

    const ownerRead = await firestoreRequest(base + ":batchGet", accessToken, {
      documents: [claimName, ownerName], transaction
    });
    const docs = Array.isArray(ownerRead) ? ownerRead : [ownerRead];
    const found = new Map(docs.filter(x => x.document).map(x => [x.document.name, x.document]));
    const target = found.get(claimName);
    const owner = found.get(ownerName);
    const existingUid = readString(target, "uid");

    if (existingUid && existingUid !== uid) {
      // End the read transaction without writing anything.
      await firestoreRequest(base + ":rollback", accessToken, { transaction }).catch(() => {});
      return { ok: false, code: "username-taken" };
    }

    const oldUsername = readString(owner, "username");
    let oldClaim = null;
    if (oldUsername && oldUsername !== username) {
      const oldRead = await firestoreRequest(base + ":batchGet", accessToken, {
        documents: [docName(project, "usernameClaims", oldUsername)], transaction
      });
      const oldDocs = Array.isArray(oldRead) ? oldRead : [oldRead];
      oldClaim = oldDocs.find(x => x.document)?.document || null;
    }

    const timestamp = new Date().toISOString();
    const createdAt = target?.fields?.createdAt || { timestampValue: timestamp };
    const writes = [
      { update: { name: claimName, fields: {
        uid: { stringValue: uid },
        createdAt,
        updatedAt: { timestampValue: timestamp }
      } } },
      { update: { name: ownerName, fields: {
        username: { stringValue: username },
        updatedAt: { timestampValue: timestamp }
      } } }
    ];
    if (oldClaim && readString(oldClaim, "uid") === uid) {
      writes.push({ delete: oldClaim.name });
    }

    try {
      await firestoreRequest(base + ":commit", accessToken, { writes, transaction });
      return { ok: true, username };
    } catch (error) {
      if (error.message === "transaction-conflict" && attempt < 2) continue;
      throw error;
    }
  }
  throw new Error("transaction-conflict");
}
async function handleReserve(request, env, origin) {
  const headers = corsHeaders(origin);
  if (!origin) return json({ ok: false, error: "origin-not-allowed" }, 403, headers);
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return json({ ok: false, error: "authentication-required" }, 401, headers);

  let body;
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "invalid-json" }, 400, headers); }
  const username = normalizeUsername(body?.username);
  if (!USERNAME_RE.test(username)) {
    return json({ ok: false, error: "invalid-username", message: "Use 3–20 characters, start with a letter, and use letters, numbers or underscores." }, 400, headers);
  }

  try {
    const uid = await verifyFirebaseToken(match[1], env);
    const accessToken = await serviceAccessToken(env);
    const result = await reserveUsername(username, uid, env, accessToken);
    return json(result, result.ok ? 200 : 409, headers);
  } catch (error) {
    const code = error.message;
    if (code === "invalid-auth") return json({ ok: false, error: "invalid-auth" }, 401, headers);
    if (code === "email-verification-required") return json({ ok: false, error: code }, 403, headers);
    if (code === "server-not-configured" || code === "server-project-mismatch") return json({ ok: false, error: "server-not-configured" }, 503, headers);
    if (code === "transaction-conflict") return json({ ok: false, error: "please-retry" }, 409, headers);
    return json({ ok: false, error: "reservation-unavailable" }, 503, headers);
  }
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ service: "zfh-username-reservation", status: "ready-for-configuration" });
    }
    const origin = allowedOrigin(request, env);
    if (request.method === "OPTIONS" && url.pathname === "/api/username/reserve") {
      if (!origin) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (url.pathname === "/api/username/reserve" && request.method === "POST") {
      return handleReserve(request, env, origin);
    }
    return json({ ok: false, error: "not-found" }, 404);
  }
};
