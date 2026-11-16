/* eslint-disable */
// BoxBuddyProxyAuth.js — minimal, safe fixes
export const handler = async (event) => {
  console.log("START BoxBuddyProxyAuth");
  // console.log("DBG version:", event?.version);
  // console.log("DBG keys:", Object.keys(event || {}));
  // console.log("DBG rc.http:", event?.requestContext?.http || null);

  try {
    // Use HTTP API v2 method first, then v1, default to POST for auth endpoints
    const method = event?.requestContext?.http?.method ?? event?.httpMethod ?? "POST";

    if (method === "OPTIONS") {
      return { statusCode: 204, headers: cors(), body: "" };
    }

    const supabaseUrl = (process.env.SUPABASE_URL || "").trim();
    const anon = (process.env.SUPABASE_ANON_KEY || "").trim();

    if (!supabaseUrl) throw new Error("Missing SUPABASE_URL");
    if (!anon) throw new Error("Missing SUPABASE_ANON_KEY");

    const rawPath = event?.rawPath || event?.requestContext?.http?.path || "";
    const rawQueryString = event?.rawQueryString || "";
    const stage = event?.requestContext?.stage || "";

    const strippedPath = stage ? rawPath.replace(new RegExp(`^/${stage}`), "") : rawPath;
    // Ensure /auth/v1 prefix
    const targetPath = strippedPath.replace(/^\/auth(?!\/v1)/, "/auth/v1");
    const targetUrl = `${supabaseUrl}${targetPath}${rawQueryString ? "?" + rawQueryString : ""}`;

    // Clean inbound headers and set required Supabase auth headers
    const { host, "content-length": _len, ...inHeaders } = event.headers || {};
    const proxiedHeaders = {
      ...inHeaders,
      "content-type": inHeaders?.["content-type"] || inHeaders?.["Content-Type"] || "application/json",
      apikey: anon,
      authorization: event.headers?.authorization || `Bearer ${anon}`,
    };
    delete proxiedHeaders.host;
    delete proxiedHeaders["content-length"];

    // Body handling: forward raw body unchanged
    const isGetOrHead = method === "GET" || method === "HEAD";
    const rawBody = isGetOrHead
      ? undefined
      : (event?.isBase64Encoded
          ? Buffer.from(event.body || "", "base64")
          : (event?.body ?? undefined));

    // console.log(JSON.stringify({
    //   msg: "Proxying to Supabase",
    //   method,
    //   targetUrl,
    //   bodyLen: rawBody ? (Buffer.isBuffer(rawBody) ? rawBody.length : String(rawBody).length) : 0,
    // }));

    const response = await fetch(targetUrl, {
      method,
      headers: proxiedHeaders,
      ...(rawBody !== undefined ? { body: rawBody } : {}),
    });

    const contentType = response.headers.get("content-type") || "application/json";
    const text = await response.text();
    // Status only: auth responses carry access and refresh tokens.
    console.log("Fetch status:", response.status);

    return {
      statusCode: response.status,
      headers: { ...cors(), "Content-Type": contentType },
      body: text,
    };
  } catch (err) {
    console.error("Proxy error:", err);
    return {
      statusCode: 502,
      headers: { ...cors(), "Content-Type": "application/json" },
      body: JSON.stringify({ error: "proxy_failed", detail: String(err?.message || err) }),
    };
  }
};

function cors() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization,content-type",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
  };
}
