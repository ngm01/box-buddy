import { beforeEach, describe, expect, it, vi } from 'vitest'
import { friendlyAuthError } from 'src/utils/authErrors'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('friendlyAuthError', () => {
  it('maps known Supabase codes', () => {
    expect(friendlyAuthError({ code: 'invalid_credentials', status: 400 })).toMatch(/don’t match/)
  })

  it('treats fetch failures as network errors', () => {
    expect(friendlyAuthError(new TypeError('Failed to fetch'))).toMatch(/Can’t reach Box Buddy/)
  })

  it('maps signup trigger errors hidden in the message', () => {
    expect(friendlyAuthError({ message: 'ERROR: display_name_taken', status: 500 })).toMatch(
      /already taken/,
    )
    expect(friendlyAuthError({ message: 'Database error saving new user', status: 500 })).toMatch(
      /couldn’t create your account/,
    )
  })

  it('passes our own messages through, but not unknown Supabase ones', () => {
    expect(friendlyAuthError(new Error('Current password is incorrect'))).toBe(
      'Current password is incorrect',
    )
    expect(friendlyAuthError({ message: 'internal detail', status: 500 })).toBe(
      'Something went wrong. Please try again.',
    )
    expect(friendlyAuthError(null)).toBe('Something went wrong. Please try again.')
  })

  it('always logs the raw error', () => {
    const err = { code: 'weak_password' }
    friendlyAuthError(err, 'signup')
    expect(console.error).toHaveBeenCalledWith('[signup]', err)
  })
})
