import { vi } from 'vitest'

// Each Lambda caches its secrets at module level, so every test gets a fresh
// copy of the handler and of the stubs it shares state with.
export const loadLambda = async (name, { secrets, env = {} } = {}) => {
  vi.resetModules()
  for (const [key, value] of Object.entries({ SUPABASE_URL: 'https://x.supabase.co', SECRET_ID: 'boxbuddy/test', ...env })) {
    vi.stubEnv(key, value)
  }
  const { secretsStub } = await import('@aws-sdk/client-secrets-manager')
  const { supabaseStub } = await import('@supabase/supabase-js')
  const { stripeStub } = await import('stripe')
  secretsStub.value = JSON.stringify(secrets ?? {})
  const { handler, ...rest } = await import(`../../backend/lambdas/${name}/index.mjs`)
  return { handler, secretsStub, supabaseStub, stripeStub, ...rest }
}

export const body = (res) => JSON.parse(res.body)
