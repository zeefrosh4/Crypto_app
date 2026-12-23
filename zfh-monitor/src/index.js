const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};

function constantTimeEqual(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) {
    difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return difference === 0;
}

function safeProviderCode(value) {
  if (typeof value !== "string") return undefined;
  const match = value.match(/gcp_[a-z_]+/i);
  return match ? match[0].toLowerCase() : undefined;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return Response.json({
        service: "zfh-monitor",
        status: "ok",
        mode: "read-only-bootstrap",
        firebaseConnected: false
      }, { headers: JSON_HEADERS });
    }

    if (request.method === "POST" && url.pathname === "/internal/firebase-check") {
      if (!env.MONITOR_ADMIN_TOKEN) {
        return Response.json({ error: "Monitor authentication is not configured" }, {
          status: 503,
          headers: JSON_HEADERS
        });
      }

      const authorization = request.headers.get("Authorization") || "";
      const expected = `Bearer ${env.MONITOR_ADMIN_TOKEN}`;
      if (!constantTimeEqual(authorization, expected)) {
        return Response.json({ error: "Unauthorized" }, {
          status: 401,
          headers: JSON_HEADERS
        });
      }

      // Read-only diagnostic: never return Firestore documents or response bodies.
      try {
        const response = await env.GCP_READONLY.fetch(
          "https://firestore.googleapis.com/v1/projects/zeefrosh/databases/(default)/documents/users?pageSize=1",
          { method: "GET" }
        );

        let providerCode;
        if (!response.ok) {
          // Google API error metadata only; document payloads are never read.
          try {
            const errorPayload = await response.json();
            providerCode = safeProviderCode(errorPayload?.error?.status) ||
              safeProviderCode(errorPayload?.error?.message);
          } catch {
            // Ignore non-JSON error responses.
          }
        }

        console.log("zfh-monitor firestore diagnostic", JSON.stringify({
          stage: "firestore_api",
          httpStatus: response.status,
          providerCode: providerCode || null
        }));

        return Response.json({
          service: "zfh-monitor",
          firebaseConnected: response.ok,
          firestoreHttpStatus: response.status,
          diagnosticStage: "firestore_api",
          providerCode: providerCode || null
        }, {
          status: response.ok ? 200 : 503,
          headers: JSON_HEADERS
        });
      } catch (error) {
        const providerCode = safeProviderCode(error?.message) ||
          safeProviderCode(error?.name);
        console.error("zfh-monitor federation diagnostic", JSON.stringify({
          stage: "federated_fetch",
          providerCode: providerCode || null,
          errorName: typeof error?.name === "string" ? error.name.slice(0, 60) : "Error"
        }));

        return Response.json({
          service: "zfh-monitor",
          firebaseConnected: false,
          diagnosticStage: "federated_fetch",
          providerCode: providerCode || null,
          error: "Federated credential request failed"
        }, { status: 503, headers: JSON_HEADERS });
      }
    }

    return new Response("Not found", {
      status: 404,
      headers: { "Cache-Control": "no-store" }
    });
  }
};
