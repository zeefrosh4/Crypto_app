const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};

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

    // This diagnostic checks that the federated read-only identity can reach
    // Firestore. It discards the response body and never returns member data.
    if (request.method === "POST" && url.pathname === "/internal/firebase-check") {
      try {
        const response = await env.GCP_READONLY.fetch(
          "https://firestore.googleapis.com/v1/projects/zeefrosh/databases/(default)/documents:listCollectionIds",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pageSize: 1 })
          }
        );

        // Do not expose Firestore response content, collection names, or errors.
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
