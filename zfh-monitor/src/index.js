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
      // Fail closed if the admin token has not been configured.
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

      // This diagnostic checks the federated read-only identity. It discards
      // the Firestore response body and never returns member data.
      try {
        const response = await env.GCP_READONLY.fetch(
          "https://firestore.googleapis.com/v1/projects/zeefrosh/databases/(default)/documents:listCollectionIds",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pageSize: 1 })
          }
        );

        return Response.json({
          service: "zfh-monitor",
          firebaseConnected: response.ok,
          firestoreHttpStatus: response.status
        }, {
          status: response.ok ? 200 : 503,
          headers: JSON_HEADERS
        });
      } catch {
        return Response.json({
          service: "zfh-monitor",
          firebaseConnected: false,
          error: "Federated Firestore check failed"
        }, { status: 503, headers: JSON_HEADERS });
      }
    }

    return new Response("Not found", {
      status: 404,
      headers: { "Cache-Control": "no-store" }
    });
  }
};
