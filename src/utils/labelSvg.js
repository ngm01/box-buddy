import QRCode from 'qrcode'

// Label sizes, matched to common US label stock. Every output (preview, web
// print, iOS print, PNG, SVG) is drawn from the one SVG built here, so they
// can't drift apart. Units are millimetres.
export const LABEL_PRESETS = {
  small: { label: 'Small', stock: 'Avery 5160 · 2⅝ × 1 in', widthMm: 66.675, heightMm: 25.4 },
  medium: { label: 'Medium', stock: 'Avery 5163 · 4 × 2 in', widthMm: 101.6, heightMm: 50.8 },
  large: { label: 'Large', stock: 'Shipping label · 4 × 6 in', widthMm: 101.6, heightMm: 152.4 },
}

export const DEFAULT_PRESET = 'small'

// 'label' is the full label (QR, name, ID); 'qr' is the QR code alone, a
// square on the preset's short side.
export const getLabelSize = (presetKey, variant) => {
  const preset = LABEL_PRESETS[presetKey] ?? LABEL_PRESETS[DEFAULT_PRESET]
  if (variant === 'qr') {
    const side = Math.min(preset.widthMm, preset.heightMm)
    return { widthMm: side, heightMm: side }
  }
  return { widthMm: preset.widthMm, heightMm: preset.heightMm }
}

const escapeXml = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

// Arial bold averages about 0.58em per character.
const charsThatFit = (fontSize, maxWidth) => Math.max(4, Math.floor(maxWidth / (fontSize * 0.58)))

// Shrinks the font (down to `minSize`) until the longest word fits on a line,
// so words aren't split mid-way unless they're very long.
const fitFontSize = (text, fontSize, minSize, maxWidth) => {
  const longestWord = Math.max(...String(text).split(/\s+/).map((w) => w.length))
  let size = fontSize
  while (size > minSize && longestWord > charsThatFit(size, maxWidth)) size *= 0.9
  return Math.max(size, minSize)
}

// SVG text doesn't wrap, so break the name into at most `maxLines` lines by
// estimated width, ending with an ellipsis if it still doesn't fit.
const wrapText = (text, fontSize, maxWidth, maxLines) => {
  const maxChars = charsThatFit(fontSize, maxWidth)
  const words = String(text).split(/\s+/).filter(Boolean)
  const lines = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (candidate.length <= maxChars) {
      current = candidate
      continue
    }
    if (current) lines.push(current)
    current = word
    // A single word longer than a line is split across lines.
    while (current.length > maxChars) {
      lines.push(current.slice(0, maxChars))
      current = current.slice(maxChars)
    }
  }
  if (current) lines.push(current)
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  kept[maxLines - 1] = `${kept[maxLines - 1].slice(0, maxChars - 1).trimEnd()}…`
  return kept
}

// The QR code as a nested <svg>, positioned and sized in the parent's units.
const qrSvgAt = async (value, x, y, size) => {
  const svg = await QRCode.toString(value, { type: 'svg', errorCorrectionLevel: 'H', margin: 1 })
  return svg.trim().replace('<svg ', `<svg x="${x}" y="${y}" width="${size}" height="${size}" `)
}

const textLines = (lines, { x, y, fontSize, anchor = 'start', weight = 400, color }) =>
  lines
    .map(
      (line, i) =>
        `<text x="${x}" y="${y + i * fontSize * 1.2}" fill="${color}" font-size="${fontSize}" ` +
        `font-family="Arial, Helvetica, sans-serif" font-weight="${weight}" ` +
        `text-anchor="${anchor}">${escapeXml(line)}</text>`,
    )
    .join('\n  ')

/**
 * Builds a label as a standalone SVG string sized in millimetres.
 *
 * @param {{ qrValue: string, name: string, identifier?: string,
 *   preset: keyof LABEL_PRESETS, variant: 'label' | 'qr' }} options
 */
export async function buildLabelSvg({ qrValue, name, identifier = '', preset, variant }) {
  const { widthMm: w, heightMm: h } = getLabelSize(preset, variant)
  const parts = []

  if (variant === 'qr') {
    parts.push(await qrSvgAt(qrValue, 0, 0, w))
  } else if (h > w) {
    // Portrait (4×6): QR across the top, name and ID centred underneath.
    const pad = 6
    const qrSize = w - pad * 2
    parts.push(await qrSvgAt(qrValue, pad, pad, qrSize))
    const nameSize = fitFontSize(name, 9, 6, w - pad * 2)
    const lines = wrapText(name, nameSize, w - pad * 2, 3)
    const nameY = pad + qrSize + 6 + nameSize
    parts.push(textLines(lines, { x: w / 2, y: nameY, fontSize: nameSize, anchor: 'middle', weight: 700, color: '#111827' }))
    if (identifier) {
      const idY = nameY + lines.length * nameSize * 1.2 + 2
      parts.push(textLines([identifier], { x: w / 2, y: idY, fontSize: 5, anchor: 'middle', color: '#455a64' }))
    }
  } else {
    // Landscape: QR on the left, name and ID to its right.
    const pad = h * 0.08
    const qrSize = h - pad * 2
    parts.push(await qrSvgAt(qrValue, pad, pad, qrSize))
    const textX = pad + qrSize + pad
    const textWidth = w - textX - pad
    const nameSize = fitFontSize(name, h * 0.14, h * 0.1, textWidth)
    const idSize = Math.min(nameSize * 0.65, h * 0.09)
    const lines = wrapText(name, nameSize, textWidth, 3)
    const blockHeight = lines.length * nameSize * 1.2 + (identifier ? idSize * 1.6 : 0)
    const nameY = (h - blockHeight) / 2 + nameSize
    parts.push(textLines(lines, { x: textX, y: nameY, fontSize: nameSize, weight: 700, color: '#111827' }))
    if (identifier) {
      const idY = nameY + (lines.length - 1) * nameSize * 1.2 + idSize * 1.6
      parts.push(textLines([identifier], { x: textX, y: idY, fontSize: idSize, color: '#455a64' }))
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="#ffffff"/>
  ${parts.join('\n  ')}
</svg>`
}

export const svgToDataUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

// Rasterizes a label SVG at `dpi` for PNG download and iOS printing.
export async function svgToPngBlob(svg, { widthMm, heightMm }, dpi = 300) {
  const width = Math.round((widthMm / 25.4) * dpi)
  const height = Math.round((heightMm / 25.4) * dpi)
  const img = new Image()
  img.width = width
  img.height = height
  await new Promise((resolve, reject) => {
    img.onload = resolve
    img.onerror = () => reject(new Error('Could not render the label.'))
    img.src = svgToDataUrl(svg)
  })
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(img, 0, 0, width, height)
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not render the label.'))), 'image/png'),
  )
}
