import { describe, expect, it } from 'vitest'
import {
  getBoxPath,
  getBoxQrValue,
  getBoxShortIdentifier,
  getBoxShortPath,
} from 'src/utils/boxQr'
import { parseBoxQrUrl } from 'src/utils/boxQrUrl'

describe('getBoxPath', () => {
  it('encodes each segment', () => {
    expect(getBoxPath('nat', 'Garage / Shelf #2')).toBe('/boxes/nat/Garage%20%2F%20Shelf%20%232')
  })
})

describe('getBoxQrValue', () => {
  it('uses the short link on the canonical apex', () => {
    expect(getBoxQrValue({ short_id: 'ab12cd', name: 'x', display_name: 'y' })).toBe(
      'https://boxbuddy.io/b/ab12cd',
    )
  })

  it('falls back to the name URL on the stored origin for old boxes', () => {
    const box = { display_name: 'nat', name: 'Old Box', qr_code_url: 'https://dev.boxbuddy.io/x' }
    expect(getBoxQrValue(box)).toBe('https://dev.boxbuddy.io/boxes/nat/Old%20Box')
  })

  it('returns the stored URL, or empty, when nothing else is known', () => {
    expect(getBoxQrValue({ qr_code_url: 'https://boxbuddy.io/legacy' })).toBe(
      'https://boxbuddy.io/legacy',
    )
    expect(getBoxQrValue(null)).toBe('')
  })
})

describe('getBoxShortIdentifier', () => {
  it('prefers the short id, else the last 8 of the uuid', () => {
    expect(getBoxShortIdentifier({ short_id: 'ab12cd' })).toBe('ID: ab12cd')
    expect(getBoxShortIdentifier({ id: '0000-1111-22223333' })).toBe('ID: 22223333')
    expect(getBoxShortIdentifier({})).toBe('')
  })
})

describe('parseBoxQrUrl', () => {
  it('reads a short link', () => {
    expect(parseBoxQrUrl('https://boxbuddy.io/b/ab12cd')).toEqual({
      ok: true,
      shortId: 'ab12cd',
      path: getBoxShortPath('ab12cd'),
    })
  })

  it('reads an old name link from the dev origin, trimming whitespace', () => {
    expect(parseBoxQrUrl('  https://dev.boxbuddy.io/boxes/nat/Old%20Box\n')).toEqual({
      ok: true,
      displayName: 'nat',
      boxName: 'Old Box',
      path: '/boxes/nat/Old%20Box',
    })
  })

  it('rejects other sites and non-URLs', () => {
    expect(parseBoxQrUrl('https://evil.com/b/ab12cd')).toEqual({ ok: false, reason: 'not_box_buddy' })
    expect(parseBoxQrUrl('just some text')).toEqual({ ok: false, reason: 'not_box_buddy' })
  })

  it('flags Box Buddy URLs that are not box links', () => {
    expect(parseBoxQrUrl('https://boxbuddy.io/account')).toEqual({ ok: false, reason: 'malformed' })
    expect(parseBoxQrUrl('https://boxbuddy.io/boxes/nat/%E0%A4%A')).toEqual({
      ok: false,
      reason: 'malformed',
    })
  })
})
