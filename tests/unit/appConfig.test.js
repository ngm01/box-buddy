import { afterEach, describe, expect, it, vi } from 'vitest'

// app.config resolves its URLs at import time, so each case sets the env
// and re-imports a fresh copy.
const load = async (env) => {
  vi.resetModules()
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
  return import('src/config/app.config')
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('app.config in production', () => {
  it('uses the canonical apex when nothing is set', async () => {
    const cfg = await load({ NODE_ENV: 'production', WEB_BASE_URL: '', DOMAIN: '' })
    expect(cfg.safeWebBaseUrl).toBe('https://boxbuddy.io')
  })

  it('accepts an approved origin, adding https to a bare domain', async () => {
    const cfg = await load({ NODE_ENV: 'production', WEB_BASE_URL: '', DOMAIN: 'dev.boxbuddy.io' })
    expect(cfg.safeWebBaseUrl).toBe('https://dev.boxbuddy.io')
  })

  it('rejects an unapproved origin and falls back to the apex', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const cfg = await load({ NODE_ENV: 'production', WEB_BASE_URL: 'http://localhost:9000', DOMAIN: '' })
    expect(cfg.safeWebBaseUrl).toBe('https://boxbuddy.io')
    expect(console.warn).toHaveBeenCalled()
  })
})

describe('app.config outside production', () => {
  it('uses WEB_BASE_URL as given', async () => {
    const cfg = await load({ NODE_ENV: 'development', WEB_BASE_URL: 'http://localhost:9000/', DOMAIN: '' })
    expect(cfg.safeWebBaseUrl).toBe('http://localhost:9000')
    expect(cfg.getQrBaseUrlOrThrow()).toBe('http://localhost:9000')
  })

  it('refuses to build QR URLs with no base configured', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const cfg = await load({ NODE_ENV: 'development', WEB_BASE_URL: '', DOMAIN: '' })
    expect(() => cfg.getQrBaseUrlOrThrow()).toThrow(/WEB_BASE_URL/)
  })
})
