// POST /payments/checkout — replaces the stub.
// Creates a Stripe Checkout Session (hosted redirect) for a credit pack.
// Web only; native platforms purchase through RevenueCat instead.
//
// Env vars:
//   SECRET_ID                  Secrets Manager secret, a JSON object holding:
//                                STRIPE_SECRET_KEY  sk_... (test or live)
//   SUPABASE_URL               https://<project>.supabase.co
//   SUPABASE_ANON_KEY          anon (publishable) key — only used to verify the
//                              caller's JWT via auth.getUser(); this function
//                              needs no elevated Supabase access
//   WEB_APP_URL                e.g. https://boxbuddy.io: the success/cancel redirect
//                              target when the request's Origin isn't allowed
//   ALLOWED_RETURN_ORIGINS     optional, comma-separated extra origins to send
//                              Stripe back to (the defaults are below)
//   STRIPE_PRICE_CREDITS_50    price_... for the $4.99 pack
//   STRIPE_PRICE_CREDITS_200   price_... for the $14.99 pack
//   STRIPE_PRICE_CREDITS_600   price_... for the $34.99 pack

import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager'
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'

const supabaseAuth = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
  auth: { persistSession: false },
})

// Pack ids must match src/constants/credits.js and the store product ids.
const PACKS = {
  credits_50: { credits: 50, priceId: process.env.STRIPE_PRICE_CREDITS_50 },
  credits_200: { credits: 200, priceId: process.env.STRIPE_PRICE_CREDITS_200 },
  credits_600: { credits: 600, priceId: process.env.STRIPE_PRICE_CREDITS_600 },
}

const REQUIRED_SECRETS = ['STRIPE_SECRET_KEY']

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

  const clients = { stripe: new Stripe(secrets.STRIPE_SECRET_KEY) }
  cached = { expiresAt: Date.now() + SECRET_TTL_MS, clients }
  return clients
}

// Stripe sends the buyer back to the site they started from, so one deploy
// serves prod, dev and local dev. Anything else falls back to WEB_APP_URL,
// so a forged Origin can't make Stripe redirect to an arbitrary site.
const DEFAULT_RETURN_ORIGINS = [
  'https://boxbuddy.io',
  'https://www.boxbuddy.io',
  'https://dev.boxbuddy.io',
]
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/

export const pickReturnOrigin = (origin, env = process.env) => {
  const fallback = (env.WEB_APP_URL || 'https://boxbuddy.io').replace(/\/$/, '')
  if (!origin) return fallback
  const extra = (env.ALLOWED_RETURN_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean)
  const allowed = [...DEFAULT_RETURN_ORIGINS, ...extra]
  return allowed.includes(origin) || LOCAL_ORIGIN.test(origin) ? origin : fallback
}

const response = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const handler = async (event) => {
  const authHeader = event.headers?.authorization || event.headers?.Authorization || ''
  const token = authHeader.replace(/^Bearer\s+/i, '')
  if (!token) return response(401, { error: 'Missing bearer token' })

  const { data, error } = await supabaseAuth.auth.getUser(token)
  if (error || !data?.user) return response(401, { error: 'Invalid token' })
  const userId = data.user.id

  let packId
  try {
    const rawBody = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body
    packId = JSON.parse(rawBody || '{}').packId
  } catch {
    return response(400, { error: 'Invalid JSON body' })
  }

  const pack = PACKS[packId]
  if (!pack || !pack.priceId) return response(400, { error: `Unknown pack: ${packId}` })

  let clients
  try {
    clients = await getClients()
  } catch (err) {
    console.error('Failed to load secrets:', err.message)
    return response(500, { error: 'Server configuration error' })
  }

  const webAppUrl = pickReturnOrigin(event.headers?.origin || event.headers?.Origin)

  try {
    const session = await clients.stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{ price: pack.priceId, quantity: 1 }],
      client_reference_id: userId,
      // Consumed by the Stripe webhook to grant credits — keep in sync there.
      metadata: { user_id: userId, product_id: packId, credits: String(pack.credits) },
      // The web app uses vue-router history mode — plain paths, no '#'.
      success_url: `${webAppUrl}/purchase/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${webAppUrl}/purchase/cancel`,
    })

    return response(200, { url: session.url })
  } catch (err) {
    console.error('Failed to create checkout session:', err)
    return response(500, { error: 'Failed to create checkout session' })
  }
}
