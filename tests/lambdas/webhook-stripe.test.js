import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { body, loadLambda } from './load.js'

const SECRETS = {
  STRIPE_SECRET_KEY: 'sk_test_x',
  STRIPE_WEBHOOK_SECRET: 'whsec_x',
  SUPABASE_SERVICE_ROLE_KEY: 'service_x',
}
const USER = '11111111-2222-3333-4444-555555555555'

const paidSession = (overrides = {}) => ({
  id: 'cs_1',
  payment_intent: 'pi_1',
  payment_status: 'paid',
  amount_total: 499,
  currency: 'usd',
  metadata: { user_id: USER, credits: '50', product_id: 'credits_50' },
  ...overrides,
})

const event = { headers: { 'stripe-signature': 'sig' }, body: '{"raw":true}' }

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('webhook-stripe', () => {
  it('returns 500 when a secret is missing', async () => {
    const { handler } = await loadLambda('webhook-stripe', { secrets: { STRIPE_SECRET_KEY: 'sk' } })
    expect((await handler(event)).statusCode).toBe(500)
  })

  it('rejects a bad signature with 400', async () => {
    const { handler, stripeStub } = await loadLambda('webhook-stripe', { secrets: SECRETS })
    stripeStub.constructEvent = () => {
      throw new Error('No signatures found')
    }
    expect((await handler(event)).statusCode).toBe(400)
  })

  it('verifies the raw body, decoding base64', async () => {
    const { handler, stripeStub } = await loadLambda('webhook-stripe', { secrets: SECRETS })
    const seen = []
    stripeStub.constructEvent = (...args) => {
      seen.push(args)
      return { type: 'customer.created', data: { object: {} } }
    }
    await handler({ ...event, isBase64Encoded: true, body: Buffer.from('{"a":1}').toString('base64') })
    expect(seen[0]).toEqual(['{"a":1}', 'sig', 'whsec_x'])
  })

  it('ignores other event types and unpaid sessions', async () => {
    const { handler, stripeStub } = await loadLambda('webhook-stripe', { secrets: SECRETS })
    stripeStub.constructEvent = () => ({ type: 'customer.created', data: { object: {} } })
    expect(body(await handler(event))).toEqual({ ignored: true })

    stripeStub.constructEvent = () => ({
      type: 'checkout.session.completed',
      data: { object: paidSession({ payment_status: 'unpaid' }) },
    })
    expect(body(await handler(event))).toMatchObject({ ignored: true, reason: 'not paid yet' })
  })

  it('acknowledges bad metadata without granting', async () => {
    const { handler, stripeStub, supabaseStub } = await loadLambda('webhook-stripe', { secrets: SECRETS })
    supabaseStub.rpc = vi.fn()
    stripeStub.constructEvent = () => ({
      type: 'checkout.session.completed',
      data: { object: paidSession({ metadata: { user_id: USER, credits: 'lots' } }) },
    })
    const res = await handler(event)
    expect(res.statusCode).toBe(200)
    expect(body(res).reason).toBe('bad metadata')
    expect(supabaseStub.rpc).not.toHaveBeenCalled()
  })

  it('grants credits keyed on the payment intent', async () => {
    const { handler, stripeStub, supabaseStub } = await loadLambda('webhook-stripe', { secrets: SECRETS })
    stripeStub.constructEvent = () => ({ type: 'checkout.session.completed', data: { object: paidSession() } })
    supabaseStub.rpc = vi.fn(async () => ({ data: [{ granted: true }], error: null }))

    const res = await handler(event)
    expect(res.statusCode).toBe(200)
    expect(body(res)).toEqual({ granted: true })
    expect(supabaseStub.rpc).toHaveBeenCalledWith('grant_purchased_credits', {
      p_user_id: USER,
      p_credits: 50,
      p_reference_id: 'stripe:pi_1',
      p_metadata: { product_id: 'credits_50', platform: 'web', amount_total: 499, currency: 'usd' },
    })
    expect(supabaseStub.keys).toContain('service_x')
  })

  it('answers a duplicate delivery with 200 and granted: false', async () => {
    const { handler, stripeStub, supabaseStub } = await loadLambda('webhook-stripe', { secrets: SECRETS })
    stripeStub.constructEvent = () => ({
      type: 'checkout.session.async_payment_succeeded',
      data: { object: paidSession() },
    })
    supabaseStub.rpc = async () => ({ data: { granted: false }, error: null })
    const res = await handler(event)
    expect(res.statusCode).toBe(200)
    expect(body(res)).toEqual({ granted: false })
  })

  it('returns 500 when the grant fails, so Stripe retries', async () => {
    const { handler, stripeStub, supabaseStub } = await loadLambda('webhook-stripe', { secrets: SECRETS })
    stripeStub.constructEvent = () => ({ type: 'checkout.session.completed', data: { object: paidSession() } })
    supabaseStub.rpc = async () => ({ data: null, error: new Error('db down') })
    expect((await handler(event)).statusCode).toBe(500)
  })
})
