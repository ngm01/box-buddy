import { describe, expect, it } from 'vitest'
import { errorText, formatDate, normalizeTags } from 'src/utils/format'

describe('normalizeTags', () => {
  it('splits strings and cleans arrays', () => {
    expect(normalizeTags(' a, b ,,c ')).toEqual(['a', 'b', 'c'])
    expect(normalizeTags([' a ', '', null, 2])).toEqual(['a', '2'])
    expect(normalizeTags(undefined)).toEqual([])
  })
})

describe('formatDate', () => {
  it('formats a date, or a dash when missing', () => {
    expect(formatDate('2026-12-04T12:00:00Z')).toBe('Dec 4, 2026')
    expect(formatDate(null)).toBe('—')
  })
})

describe('errorText', () => {
  it('prefers the API message, then the error message', () => {
    expect(errorText({ response: { data: { message: 'api says' } }, message: 'x' })).toBe('api says')
    expect(errorText(new Error('plain'))).toBe('plain')
    expect(errorText(undefined)).toBe('Something went wrong. Please try again.')
  })
})
