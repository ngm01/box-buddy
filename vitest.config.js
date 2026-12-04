import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  test: {
    projects: [
      {
        // Plain JS modules from the app: no Quasar, no browser.
        resolve: { alias: { src: here('./src') } },
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.js'],
          environment: 'node',
          env: { WEB_BASE_URL: 'https://boxbuddy.io' },
        },
      },
      {
        // Lambda handlers. Their node_modules are gitignored, so the three
        // SDKs they use are replaced with stubs the tests control.
        resolve: {
          alias: {
            stripe: here('./tests/lambdas/stubs/stripe.js'),
            '@supabase/supabase-js': here('./tests/lambdas/stubs/supabase.js'),
            '@aws-sdk/client-secrets-manager': here('./tests/lambdas/stubs/secrets-manager.js'),
          },
        },
        test: {
          name: 'lambdas',
          include: ['tests/lambdas/**/*.test.js'],
          environment: 'node',
        },
      },
    ],
  },
})
