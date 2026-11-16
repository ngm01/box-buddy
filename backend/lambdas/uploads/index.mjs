// POST /uploads/presign — deployed as boxBuddyUploads.
// Issues a 60-second presigned S3 PUT URL for a scan image, under the
// caller's user id. Uses the AWS SDK that the Lambda runtime provides, so the
// deployment package is this one file.
//
// Env vars:
//   UPLOADS_BUCKET     bucket the app uploads scan images to
//   SUPABASE_URL       https://<project>.supabase.co
//   SUPABASE_ANON_KEY  anon (publishable) key, only used to check the caller's
//                      token; not a secret
import crypto from "crypto";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const REGION = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION;
const BUCKET = process.env.UPLOADS_BUCKET;
const SUPABASE_URL = (process.env.SUPABASE_URL || "").trim();
const SUPABASE_ANON_KEY = (process.env.SUPABASE_ANON_KEY || "").trim();

const s3 = new S3Client({ region: REGION });

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      "content-type": "application/json",
      // If you handle CORS elsewhere in HTTP API, you can remove these.
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "POST,OPTIONS",
      "access-control-allow-headers": "content-type,authorization",
    },
    body: JSON.stringify(body),
  };
}

// Return the caller's user id, or null if Supabase rejects the token.
// /identify only accepts keys under this id, so it must be the real user.
async function verifyUserId(event) {
  const authHeader =
    event?.headers?.authorization || event?.headers?.Authorization || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;

  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const user = await res.json().catch(() => null);
  return user?.id ?? null;
}

export const handler = async (event) => {
  try {
    if (!BUCKET) return json(500, { error: "UPLOADS_BUCKET is not set" });
    if (!REGION) return json(500, { error: "AWS region is not set" });
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      return json(500, { error: "SUPABASE_URL and SUPABASE_ANON_KEY must be set" });
    }

    if (event?.requestContext?.http?.method === "OPTIONS") {
      return json(200, { ok: true });
    }

    const userId = await verifyUserId(event);
    if (!userId) return json(401, { error: "Missing or invalid Authorization header" });

    const rawBody = event?.body || "";
    const body = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;

    const { contentType, originalName } = body || {};
    if (!contentType || typeof contentType !== "string") {
      return json(400, { error: "contentType is required" });
    }
    if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
      return json(400, { error: `Unsupported contentType: ${contentType}` });
    }

    const ext =
      contentType === "image/jpeg" ? "jpg" :
      contentType === "image/png" ? "png" :
      contentType === "image/webp" ? "webp" :
      (contentType === "image/heic" || contentType === "image/heif") ? "heic" :
      "img";

    const safeBase =
      (typeof originalName === "string" && originalName.trim())
        ? originalName.trim().replace(/\.[^.]*$/, "").replace(/[^\w.-]+/g, "_").slice(0, 60) || "upload"
        : "upload";

    const id = crypto.randomUUID();
    const key = `${userId}/${new Date().toISOString().slice(0, 10)}/${id}_${safeBase}.${ext}`;

    const cmd = new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      ContentType: contentType,
      // Optional: helps later if you want to auto-expire by lifecycle rules/prefixes
      Metadata: { originalname: safeBase },
    });

    const uploadUrl = await getSignedUrl(s3, cmd, { expiresIn: 60 }); // 60 seconds

    return json(200, { uploadUrl, key, bucket: BUCKET });
  } catch (err) {
    console.error("uploads/presign error:", err);
    return json(500, { error: "Internal server error" });
  }
};

