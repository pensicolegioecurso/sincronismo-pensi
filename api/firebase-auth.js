const HOP_BY_HOP_HEADERS = [
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
];

export default {
  async fetch(request) {
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID;
    if (!projectId || !/^[a-z0-9-]+$/.test(projectId)) {
      console.error("Firebase Auth proxy is missing or has an invalid project ID.");
      return new Response("Firebase Auth proxy is not configured.", { status: 500 });
    }

    if (!["GET", "HEAD", "OPTIONS", "POST"].includes(request.method)) {
      return new Response("Method not allowed.", {
        status: 405,
        headers: { Allow: "GET, HEAD, OPTIONS, POST" },
      });
    }

    const requestUrl = new URL(request.url);
    const authPath = requestUrl.searchParams.get("__firebaseAuthPath") || "";
    const pathSegments = authPath.split("/").filter(Boolean);
    if (!pathSegments.length || pathSegments.some((segment) => segment === "." || segment === "..")) {
      return new Response("Firebase Auth endpoint not found.", { status: 404 });
    }

    const query = new URLSearchParams(requestUrl.searchParams);
    query.delete("__firebaseAuthPath");
    const queryString = query.toString();
    const upstreamUrl = new URL(
      `/__/auth/${pathSegments.map(encodeURIComponent).join("/")}${queryString ? `?${queryString}` : ""}`,
      `https://${projectId}.firebaseapp.com`
    );

    const headers = new Headers(request.headers);
    [
      ...HOP_BY_HOP_HEADERS,
      "accept-encoding",
      "host",
      "x-forwarded-for",
      "x-forwarded-host",
      "x-forwarded-proto",
    ].forEach((header) => headers.delete(header));
    headers.set("x-forwarded-host", request.headers.get("x-forwarded-host") || requestUrl.host);
    headers.set("x-forwarded-proto", request.headers.get("x-forwarded-proto") || requestUrl.protocol.slice(0, -1));

    const options = {
      method: request.method,
      headers,
      redirect: "manual",
    };
    if (request.body && request.method !== "GET" && request.method !== "HEAD") {
      options.body = request.body;
      options.duplex = "half";
    }

    const upstreamResponse = await fetch(upstreamUrl, options);
    const responseHeaders = new Headers(upstreamResponse.headers);
    HOP_BY_HOP_HEADERS.forEach((header) => responseHeaders.delete(header));

    const cookies = upstreamResponse.headers.getSetCookie?.() || [];
    if (cookies.length) {
      responseHeaders.delete("set-cookie");
      cookies.forEach((cookie) => responseHeaders.append("set-cookie", cookie));
    }

    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    });
  },
};
