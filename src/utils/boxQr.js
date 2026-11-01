import { CANONICAL_WEB_BASE_URL, safeWebBaseUrl } from 'src/config/app.config'

// App path for a box. Names are user-entered, so each segment is encoded:
// a raw space ends the URL for most camera scanners, and '/', '?' or '#'
// would change which route it opens.
export const getBoxPath = (displayName, boxName) =>
  `/boxes/${encodeURIComponent(displayName)}/${encodeURIComponent(boxName)}`

// Short link for a box. short_id never changes, so a printed label survives
// renaming the box or its owner (202610310001_box_short_id.sql).
export const getBoxShortPath = (shortId) => `/b/${encodeURIComponent(shortId)}`

const originOf = (url) => {
  try {
    return new URL(url).origin
  } catch {
    return ''
  }
}

// What a printed label encodes. Every label points at the canonical apex,
// whichever deployment printed it: dev and prod share one database, so the
// apex can open any box. Boxes loaded before the short_id migration fall
// back to the old name-based URL.
export const getBoxQrValue = (box) => {
  if (box?.short_id) return `${CANONICAL_WEB_BASE_URL}${getBoxShortPath(box.short_id)}`
  if (box?.display_name && box?.name) {
    const origin = originOf(box.qr_code_url) || safeWebBaseUrl
    return `${origin}${getBoxPath(box.display_name, box.name)}`
  }
  return box?.qr_code_url || ''
}

// Printed under the box name so a label can be matched to its box by eye.
export const getBoxShortIdentifier = (box) => {
  if (box?.short_id) return `ID: ${box.short_id}`
  const id = box?.id
  if (!id) return ''
  return `ID: ${String(id).slice(-8)}`
}
