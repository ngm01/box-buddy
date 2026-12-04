import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { body, loadLambda } from './load.js'

const TOKEN = 'Bearer secret-token'
const SECRETS = { REVENUECAT_WEBHOOK_AUTH_TOKEN: TOKEN, SUPABASE_SERVICE_ROLE_KEY: 'service_x' }
const USER = '11111111-2222-3333-4444-555555555555'

const purchase = (overrides = {}) => ({
  headers: { authorization: TOKEN },
  body: JSON.stringify({
    event: {
      id: 'evt_1',
      type: 'NON_RENEWING_PURCHASE',
      app_user_id: USER,
      product_id: 'credits_200',
      transaction_id: 'txn_1',
      store: 'APP_STORE',
      price: 14.99,
      currency: 'USD',
      ...overrides,
    },
  }),
})

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('webhook-revenuecat', () => {
  it('returns 401 with no Authorization header, before loading secrets', async () => {
    const { handler, secretsStub } = await loadLambda('webhook-revenuecat', { secrets: SECRETS })
    expect((await handler({ headers: {} })).statusCode).toBe(401)
    expect(secretsStub.calls).toBe(0)
  })

  it('returns 401 for a wrong token', async () => {
    const { handler } = await loadLambda('webhook-revenuecat', { secrets: SECRETS })
    expect((await handler({ ...purchase(), headers: { Authorization: 'Bearer nope' } })).statusCode).toBe(401)
  })

  it('returns 500 when the secret is not JSON', async () => {
    const { handler, secretsStub } = await loadLambda('webhook-revenuecat')
    secretsStub.value = 'not json'
    expect((await handler(purchase())).statusCode).toBe(500)
  })

  it('returns 400 for a body that is not JSON', async () => {
    const { handler } = await loadLambda('webhook-revenuecat', { secrets: SECRETS })
    expect((await handler({ headers: { authorization: TOKEN }, body: '{' })).statusCode).toBe(400)
  })

  it('ignores other events, anonymous users and unknown products', async () => {
    const { handler, supabaseStub } = await loadLambda('webhook-revenuecat', { secrets: SECRETS })
    supabaseStub.rpc = vi.fn()
    expect(body(await handler(purchase({ type: 'INITIAL_PURCHASE' })))).toEqual({ ignored: true })
    expect(body(await handler(purchase({ app_user_id: '$RCAnonymousID:abc' }))).reason).toBe(
      'non-uuid app_user_id',
    )
    expect(body(await handler(purchase({ product_id: 'credits_9000' }))).reason).toBe('unknown product')
    expect(supabaseStub.rpc).not.toHaveBeenCalled()
  })

  it('grants the pack keyed on the store transaction id', async () => {
    const { handler, supabaseStub } = await loadLambda('webhook-revenuecat', { secrets: SECRETS })
    supabaseStub.rpc = vi.fn(async () => ({ data: [{ granted: true }], error: null }))
    const res = await handler(purchase())
    expect(body(res)).toEqual({ granted: true })
    expect(supabaseStub.rpc).toHaveBeenCalledWith('grant_purchased_credits', {
      p_user_id: USER,
      p_credits: 200,
      p_reference_id: 'rc:txn_1',
      p_metadata: { product_id: 'credits_200', platform: 'APP_STORE', price: 14.99, currency: 'USD' },
    })
  })

  it('falls back to the event id, and returns 500 on a failed grant', async () => {
    const { handler, supabaseStub } = await loadLambda('webhook-revenuecat', { secrets: SECRETS })
    supabaseStub.rpc = vi.fn(async () => ({ data: null, error: new Error('db down') }))
    const res = await handler(purchase({ transaction_id: undefined }))
    expect(res.statusCode).toBe(500)
    expect(supabaseStub.rpc.mock.calls[0][1].p_reference_id).toBe('rc:evt_1')
  })
})
