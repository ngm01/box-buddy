import { describe, expect, it } from 'vitest'
import { ilikeContains } from 'src/utils/postgrest'

describe('ilikeContains', () => {
  it('wraps a plain term in quoted wildcards', () => {
    expect(ilikeContains('garage')).toBe('"*garage*"')
  })

  it('escapes LIKE wildcards so they match literally', () => {
    expect(ilikeContains('50%_off')).toBe('"*50\\\\%\\\\_off*"')
  })

  it('keeps commas and parentheses inside the quotes', () => {
    expect(ilikeContains('a,b)')).toBe('"*a,b)*"')
  })

  it('escapes double quotes and backslashes for PostgREST', () => {
    expect(ilikeContains('say "hi"')).toBe('"*say \\"hi\\"*"')
    expect(ilikeContains('a\\b')).toBe('"*a\\\\\\\\b*"')
  })
})
