// POST /webhooks/revenuecat — grants credits after a native (iOS/Android)
// in-app purchase. RevenueCat sends one webhook per store event; consumable
// credit packs arrive as NON_RENEWING_PURCHASE. The grant is idempotent via
// grant_purchased_credits(), keyed on the store transaction id.
//
// Env vars:
//   SUPABASE_URL                     https://<project>.supabase.co
//   SECRET_ID                        Secrets Manager secret, a JSON object holding:
//     REVENUECAT_WEBHOOK_AUTH_TOKEN  exact Authorization header value configured
//                                    in the RevenueCat dashboard (recommend
//                                    "Bearer <long random string>")
//     SUPABASE_SERVICE_ROLE_KEY      service role key (required to call the grant RPC)

import { timingSafeEqual } from 'node:crypto'
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager'
import { createClient } from '@supabase/supabase-js'

// Product ids must match src/constants/credits.js and the store products.
const PRODUCT_CREDITS = {
  credits_50: 50,
  credits_200: 200,
  credits_600: 600,
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const safeEqual = (a, b) => {
  const bufA = Buffer.from(String(a || ''))
  const bufB = Buffer.from(String(b || ''))
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB)
}

const REQUIRED_SECRETS = ['REVENUECAT_WEBHOOK_AUTH_TOKEN', 'SUPABASE_SERVICE_ROLE_KEY']

const secretsClient = new SecretsManagerClient({})
const SECRET_TTL_MS = 5 * 60 * 1000

let cached

// Reloads every 5 minutes so a rotated key reaches warm containers without a
// redeploy. Failures aren't cached, so the next request tries again.
const getClients = async () => {
  if (cached && Date.now() < cached.expiresAt) return cached.clients

  const { SecretString } = await secretsClient.send(
    new GetSecretValueCommand({ SecretId: process.env.SECRET_ID }),
  )
  let secrets
  try {
    secrets = JSON.parse(SecretString)
  } catch {
    // Not the parser's message: it quotes the input, which would log the secret.
    throw new Error('Secret is not valid JSON')
  }
  for (const key of REQUIRED_SECRETS) {
    if (!secrets[key]) throw new Error(`Secret is missing ${key}`)
  }

  const clients = {
    authToken: secrets.REVENUECAT_WEBHOOK_AUTH_TOKEN,
    supabaseAdmin: createClient(process.env.SUPABASE_URL, secrets.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    }),
  }
  cached = { expiresAt: Date.now() + SECRET_TTL_MS, clients }
  return clients
}

const response = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const handler = async (event) => {
  const authHeader = event.headers?.authorization || event.headers?.Authorization
  if (!authHeader) return response(401, { error: 'Unauthorized' })

  let clients
  try {
    clients = await getClients()
  } catch (err) {
    console.error('Failed to load secrets:', err.message)
    return response(500, { error: 'Server configuration error' })
  }

  if (!safeEqual(authHeader, clients.authToken)) {
    return response(401, { error: 'Unauthorized' })
  }

  let body
  try {
    const rawBody = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body
    body = JSON.parse(rawBody || '{}')
  } catch {
    return response(400, { error: 'Invalid JSON body' })
  }

  const rcEvent = body.event
  // Consumable credit packs only — every other event type is acknowledged
  // and ignored so RevenueCat doesn't retry.
  if (!rcEvent || rcEvent.type !== 'NON_RENEWING_PURCHASE') {
    return response(200, { ignored: true })
  }

  const userId = rcEvent.app_user_id
  if (!UUID_RE.test(userId || '')) {
    // RevenueCat anonymous ids ($RCAnonymousID:...) can't map to a Supabase
    // user. Retrying won't fix it — acknowledge and log for investigation.
    console.error('Non-UUID app_user_id, cannot grant:', userId, rcEvent.id)
    return response(200, { ignored: true, reason: 'non-uuid app_user_id' })
  }

  const credits = PRODUCT_CREDITS[rcEvent.product_id]
  if (!credits) {
    console.error('Unknown product id, cannot grant:', rcEvent.product_id, rcEvent.id)
    return response(200, { ignored: true, reason: 'unknown product' })
  }

  // transaction_id is the store-level id (stable across event redeliveries
  // AND replayed store transactions); event id is the fallback.
  const referenceId = `rc:${rcEvent.transaction_id || rcEvent.id}`

  try {
    const { data, error } = await clients.supabaseAdmin.rpc('grant_purchased_credits', {
      p_user_id: userId,
      p_credits: credits,
      p_reference_id: referenceId,
      p_metadata: {
        product_id: rcEvent.product_id,
        platform: rcEvent.store,
        price: rcEvent.price,
        currency: rcEvent.currency,
      },
    })
    if (error) throw error

    const result = Array.isArray(data) ? data[0] : data
    console.log('Grant result:', referenceId, JSON.stringify(result))
    // granted=false means a duplicate delivery we already processed — still 200.
    return response(200, { granted: result?.granted ?? false })
  } catch (err) {
    console.error('Credit grant failed:', referenceId, err)
    // 5xx so RevenueCat retries with backoff.
    return response(500, { error: 'Credit grant failed' })
  }
}
