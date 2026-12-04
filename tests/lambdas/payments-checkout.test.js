import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { body, loadLambda } from './load.js'

const SECRETS = { STRIPE_SECRET_KEY: 'sk_test_x' }
const ENV = {
  SUPABASE_ANON_KEY: 'anon_x',
  WEB_APP_URL: 'https://dev.boxbuddy.io',
  STRIPE_PRICE_CREDITS_50: 'price_50',
  STRIPE_PRICE_CREDITS_200: 'price_200',
  STRIPE_PRICE_CREDITS_600: 'price_600',
}
const USER = '11111111-2222-3333-4444-555555555555'

const request = (packId, headers = {}) => ({
  headers: { authorization: 'Bearer jwt', ...headers },
  body: JSON.stringify({ packId }),
})

const load = async () => {
  const lambda = await loadLambda('payments-checkout', { secrets: SECRETS, env: ENV })
  lambda.supabaseStub.getUser = async (token) =>
    token === 'jwt' ? { data: { user: { id: USER } }, error: null } : { data: null, error: new Error('bad') }
  lambda.stripeStub.createSession = vi.fn(async () => ({ url: 'https://checkout.stripe.com/c/1' }))
  return lambda
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('payments-checkout', () => {
  it('requires a valid bearer token', async () => {
    const { handler } = await load()
    expect((await handler({ headers: {}, body: '{}' })).statusCode).toBe(401)
    expect((await handler(request('credits_50', { authorization: 'Bearer forged' }))).statusCode).toBe(401)
  })

  it('rejects bad JSON and unknown packs with 400', async () => {
    const { handler } = await load()
    expect((await handler({ headers: { authorization: 'Bearer jwt' }, body: '{' })).statusCode).toBe(400)
    expect((await handler(request('credits_9000'))).statusCode).toBe(400)
  })

  it('creates a session for the pack and returns its URL', async () => {
    const { handler, stripeStub } = await load()
    const res = await handler(request('credits_200', { origin: 'https://boxbuddy.io' }))
    expect(res.statusCode).toBe(200)
    expect(body(res)).toEqual({ url: 'https://checkout.stripe.com/c/1' })
    expect(stripeStub.createSession).toHaveBeenCalledWith({
      mode: 'payment',
      line_items: [{ price: 'price_200', quantity: 1 }],
      client_reference_id: USER,
      metadata: { user_id: USER, product_id: 'credits_200', credits: '200' },
      success_url: 'https://boxbuddy.io/purchase/success?session_id={CHECKOUT_SESSION_ID}',
      cancel_url: 'https://boxbuddy.io/purchase/cancel',
    })
  })

  it('sends buyers from an unknown origin back to WEB_APP_URL', async () => {
    const { handler, stripeStub } = await load()
    await handler(request('credits_50', { Origin: 'https://evil.com' }))
    expect(stripeStub.createSession.mock.calls[0][0].cancel_url).toBe('https://dev.boxbuddy.io/purchase/cancel')
  })

  it('returns 500 when Stripe fails', async () => {
    const { handler, stripeStub } = await load()
    stripeStub.createSession = async () => {
      throw new Error('stripe down')
    }
    expect((await handler(request('credits_50'))).statusCode).toBe(500)
  })
})

describe('pickReturnOrigin', () => {
  it('allows the apex, www, dev and localhost, nothing else', async () => {
    const { pickReturnOrigin: pick } = await load()
    const env = { WEB_APP_URL: 'https://dev.boxbuddy.io/' }
    expect(pick(undefined, env)).toBe('https://dev.boxbuddy.io')
    expect(pick('https://www.boxbuddy.io', env)).toBe('https://www.boxbuddy.io')
    expect(pick('http://localhost:9000', env)).toBe('http://localhost:9000')
    expect(pick('http://127.0.0.1:8777', env)).toBe('http://127.0.0.1:8777')
    for (const bad of ['https://evil.com', 'http://localhost.evil.com', 'https://boxbuddy.io.evil.com', 'capacitor://localhost']) {
      expect(pick(bad, env)).toBe('https://dev.boxbuddy.io')
    }
  })

  it('adds origins from ALLOWED_RETURN_ORIGINS', async () => {
    const { pickReturnOrigin: pick } = await load()
    expect(pick('https://preview.example', { ALLOWED_RETURN_ORIGINS: ' https://preview.example/ ,' })).toBe(
      'https://preview.example',
    )
  })
})
