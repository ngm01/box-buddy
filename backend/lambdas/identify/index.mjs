// POST /identify — deployed as boxBuddyProxyOpenAI.
// Fetches an uploaded scan image from S3, charges credits, and asks OpenAI to
// identify the objects in it. Uses the AWS SDK that the Lambda runtime
// provides, so the deployment package is this one file.
//
// Env vars:
//   UPLOADS_BUCKET                 bucket the app uploads scan images to
//   OPENAI_MODEL                   optional, defaults to gpt-4.1-mini
//   SUPABASE_URL                   https://<project>.supabase.co
//   SECRET_ID                      Secrets Manager secret, a JSON object holding:
//     OPENAI_API_KEY               sk-...
//     SUPABASE_SERVICE_ROLE_KEY    service role key (credit RPCs and ledger reads)
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { SecretsManagerClient, GetSecretValueCommand } from "@aws-sdk/client-secrets-manager";

const BUCKET = process.env.UPLOADS_BUCKET;
const MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";
const REGION = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION;
const SUPABASE_URL = (process.env.SUPABASE_URL || "").trim();

const CREDITS_PER_SCAN = 1;
const REQUIRED_SECRETS = ["OPENAI_API_KEY", "SUPABASE_SERVICE_ROLE_KEY"];
const SECRET_TTL_MS = 5 * 60 * 1000;

const s3 = new S3Client({ region: REGION });
const secretsClient = new SecretsManagerClient({ region: REGION });

let cachedSecrets;

// Reloads every 5 minutes so a rotated key reaches warm containers without a
// redeploy. Failures aren't cached, so the next request tries again.
async function getSecrets() {
  if (cachedSecrets && Date.now() < cachedSecrets.expiresAt) return cachedSecrets.value;

  const { SecretString } = await secretsClient.send(
    new GetSecretValueCommand({ SecretId: process.env.SECRET_ID })
  );
  let parsed;
  try {
    parsed = JSON.parse(SecretString);
  } catch {
    // Not the parser's message: it quotes the input, which would log the secret.
    throw new Error("Secret is not valid JSON");
  }
  const value = {};
  for (const name of REQUIRED_SECRETS) {
    value[name] = String(parsed[name] || "").trim();
    if (!value[name]) throw new Error(`Secret is missing ${name}`);
  }

  cachedSecrets = { expiresAt: Date.now() + SECRET_TTL_MS, value };
  return value;
}

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      "content-type": "application/json",
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "POST,OPTIONS",
      "access-control-allow-headers": "content-type,authorization",
    },
    body: JSON.stringify(body),
  };
}

function streamToBuffer(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on("data", (chunk) => chunks.push(chunk));
    stream.on("end", () => resolve(Buffer.concat(chunks)));
    stream.on("error", reject);
  });
}

function bearerToken(event) {
  const authHeader =
    event?.headers?.authorization || event?.headers?.Authorization || "";
  return authHeader.replace(/^Bearer\s+/i, "").trim();
}

/**
 * Return the caller's user id, or null if Supabase rejects the token.
 * Checked with Supabase Auth, not decoded locally: the credit calls below use
 * the service role key, which bypasses RLS, so a forged token's sub would
 * otherwise be charged.
 */
async function verifyUserId(serviceKey, token) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: serviceKey, authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const user = await res.json().catch(() => null);
  return user?.id ?? null;
}

/**
 * Call a Supabase RPC function using the service role key.
 * Returns the scalar return value of the function.
 * Throws on non-2xx with err.status and err.detail attached.
 */
async function supabaseRpc(serviceKey, fn, params) {
  const url = `${SUPABASE_URL}/rest/v1/rpc/${fn}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      authorization: `Bearer ${serviceKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(params),
  });

  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`Supabase RPC ${fn} failed (${res.status}): ${text}`);
    err.status = res.status;
    err.detail = text;
    throw err;
  }

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * Check whether a credit transaction already exists for this user + S3 key.
 * Used to validate freeRetry claims — if a prior transaction exists the retry
 * is legitimate; if not, we treat it as a normal billable call.
 */
async function priorTransactionExists(serviceKey, userId, key) {
  const url =
    `${SUPABASE_URL}/rest/v1/credit_transactions` +
    `?user_id=eq.${encodeURIComponent(userId)}` +
    `&reference_id=eq.${encodeURIComponent(key)}` +
    `&reason=eq.identify` +
    `&limit=1`;

  const res = await fetch(url, {
    method: "GET",
    headers: {
      apikey: serviceKey,
      authorization: `Bearer ${serviceKey}`,
      "content-type": "application/json",
    },
  });

  if (!res.ok) return false;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0;
}

export const handler = async (event) => {
  try {
    if (event?.requestContext?.http?.method === "OPTIONS") return json(200, { ok: true });

    // ── Env var guards ──────────────────────────────────────────────────────
    if (!BUCKET)          return json(500, { error: "UPLOADS_BUCKET is not set" });
    if (!SUPABASE_URL)    return json(500, { error: "SUPABASE_URL is not set" });

    const token = bearerToken(event);
    if (!token) return json(401, { error: "Missing or invalid Authorization header" });

    let secrets;
    try {
      secrets = await getSecrets();
    } catch (err) {
      console.error("Failed to load secrets:", err.message);
      return json(500, { error: "Server configuration error" });
    }
    const serviceKey = secrets.SUPABASE_SERVICE_ROLE_KEY;

    // ── Parse request ───────────────────────────────────────────────────────
    const rawBody = event?.body || "";
    const body = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
    const { key } = body || {};
    let { freeRetry } = body || {};

    if (!key || typeof key !== "string") return json(400, { error: "key is required" });

    // ── Auth ────────────────────────────────────────────────────────────────
    const userId = await verifyUserId(serviceKey, token);
    if (!userId) return json(401, { error: "Missing or invalid Authorization header" });

    // /uploads/presign puts every upload under the uploader's id.
    if (!key.startsWith(`${userId}/`)) return json(403, { error: "Not your upload" });

    // ── 1) Credit guard ─────────────────────────────────────────────────────
    let creditsRemaining;

    if (freeRetry === true) {
      // Validate the retry claim: a prior transaction for this key must exist.
      // If it doesn't, the caller is trying to abuse the freeRetry flag — fall
      // through to normal deduction instead of blocking them entirely.
      const isLegitimateRetry = await priorTransactionExists(serviceKey, userId, key);

      if (isLegitimateRetry) {
        console.log(`freeRetry validated for user ${userId}, key ${key} — skipping deduction`);
        // creditsRemaining stays undefined; we'll omit it from the response
        // rather than making an extra balance query for a free call.
      } else {
        console.log(`freeRetry claimed but no prior transaction found — treating as billable`);
        freeRetry = false; // fall through to deduction below
      }
    }

    if (freeRetry !== true) {
      try {
        creditsRemaining = await supabaseRpc(serviceKey, "deduct_credits", {
          p_user_id: userId,
          p_amount:  CREDITS_PER_SCAN,
          p_reason:  "identify",
          p_ref:     key,
        });
        console.log(`Deducted ${CREDITS_PER_SCAN} credits from user ${userId}. Remaining: ${creditsRemaining}`);
      } catch (err) {
        // deduct_credits raises an exception on insufficient balance.
        // Supabase surfaces this as a 400 with a PGRST / PL/pgSQL error body.
        console.warn(`Credit deduction failed for user ${userId}:`, err.detail || err.message);
        return json(402, { error: "insufficient_credits" });
      }
    }

    // ── 2) Fetch image from S3 ──────────────────────────────────────────────
    const getRes = await s3.send(
      new GetObjectCommand({ Bucket: BUCKET, Key: key })
    );

    const contentType = getRes.ContentType || "image/jpeg";
    const buffer = await streamToBuffer(getRes.Body);

    // guardrail (important for MVP)
    if (buffer.length > 8 * 1024 * 1024) {
      return json(413, { error: "Image too large; please resize before upload." });
    }

    const base64 = buffer.toString("base64");
    const imageUrl = `data:${contentType};base64,${base64}`;

    // ── 3) Call OpenAI ──────────────────────────────────────────────────────
    const prompt =
      "Identify the distinct physical objects in this image." +
      "Important: extract any identifying text, such as book titles and authors on covers or spines, and include with results for object." +
      "For books specifically, if it is possible to determine which is which, label should have form: '[TITLE] by [AUTHOR]'" +
      "Provide pixel x,y coordinates for the approximate center of each identified object." +
      "Return JSON only: { objects: [{label, coordinates, confidence_0_1, notes}] }. " +
      "Keep labels short and user-friendly. No extra keys.";

    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secrets.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: prompt },
              { type: "input_image", image_url: imageUrl },
            ],
          },
        ],
        // If you want hard JSON validation later, we can switch to Structured Outputs.
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error("OpenAI error:", res.status, errText);
      return json(502, { error: "OpenAI request failed", status: res.status, details: errText });
    }

    const data = await res.json();
    const outputText = data?.output_text ?? null;

    // ── 4) Respond ──────────────────────────────────────────────────────────
    const responseBody = {
      key,
      output_text: outputText,
      raw: data,
    };

    // Only include creditsRemaining when we actually deducted (not on freeRetry)
    if (creditsRemaining !== undefined) {
      responseBody.creditsRemaining = creditsRemaining;
    }

    return json(200, responseBody);
  } catch (err) {
    console.error("identify error:", err);
    return json(500, { error: "Internal server error" });
  }
};