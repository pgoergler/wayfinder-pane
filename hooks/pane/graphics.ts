/**
 * The drawings of the pane, as SVG sources. An `Svg` does not read the theme:
 * its colors are fixed, mid tones that read on a light and on a dark ground.
 */
export const VIOLET = '#8b5cf6'
export const SECTION_COLORS = {
  notYetSpecified: '#8b5cf6',
  outOfScope: '#e0779b',
  documents: '#14b8a6',
} as const

export type Dot = 'done' | 'in progress' | 'ready' | 'blocked' | 'error'

const DOT_COLORS: Record<Dot, string> = {
  done: '#3fa66a',
  'in progress': '#d9982b',
  ready: '#8a8a8a',
  blocked: '#d9534f',
  error: '#d9534f',
}

export const DOT_SIZE = 14

const svg = (width: number, height: number, inner: string, viewBox = `0 0 ${width} ${height}`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}">${inner}</svg>`

const DOTS: Record<Dot, (color: string) => string> = {
  done: color =>
    `<circle cx="7" cy="7" r="5" fill="${color}"/><path d="M4.6 7.2l1.7 1.7 3.2-3.6" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  'in progress': color =>
    `<circle cx="7" cy="7" r="4.5" fill="none" stroke="${color}" stroke-width="1.6"/><path d="M7 2.5a4.5 4.5 0 0 1 0 9z" fill="${color}"/>`,
  ready: color =>
    `<circle cx="7" cy="7" r="4.5" fill="none" stroke="${color}" stroke-width="1.6" stroke-dasharray="2 2"/>`,
  blocked: color =>
    `<circle cx="7" cy="7" r="4.5" fill="none" stroke="${color}" stroke-width="1.6"/><path d="M3.9 10.1l6.2-6.2" stroke="${color}" stroke-width="1.6" stroke-linecap="round"/>`,
  error: color =>
    `<path d="M7 1.6l5.8 10.4H1.2z" fill="${color}" stroke="${color}" stroke-width="1.2" stroke-linejoin="round"/><path d="M7 5.2v3.3" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/><circle cx="7" cy="10.3" r="0.8" fill="#fff"/>`,
}

/** The state of a ticket, drawn on a 14 px grid at any size. */
export const dot = (kind: Dot, size = DOT_SIZE): string =>
  svg(size, size, DOTS[kind](DOT_COLORS[kind]), '0 0 14 14')

export const BAR_WIDTH = 300
export const BAR_HEIGHT = 16

/**
 * The progress of a map: one slanted segment per ticket in a rounded frame,
 * full for a ticket done, pulsing for one in progress, dim for the others.
 */
export const segmentBar = (total: number, done: number, running: number): string => {
  const pad = 4
  const gap = 3
  const lean = 6
  const top = pad
  const bottom = BAR_HEIGHT - pad
  const count = Math.max(total, 1)
  const width = (BAR_WIDTH - 2 * pad - lean - gap * (count - 1)) / count

  let segments = ''
  for (let index = 0; index < total; index++) {
    const x = pad + index * (width + gap)
    const shape = `<polygon points="${(x + lean).toFixed(1)},${top} ${(x + lean + width).toFixed(1)},${top} ${(x + width).toFixed(1)},${bottom} ${x.toFixed(1)},${bottom}"`
    segments +=
      index < done
        ? `${shape} fill="${VIOLET}"/>`
        : index < done + running
          ? `${shape} fill="${VIOLET}" opacity="0.55"><animate attributeName="opacity" values="0.25;0.8;0.25" dur="1.6s" repeatCount="indefinite"/></polygon>`
          : `${shape} fill="${VIOLET}" opacity="0.16"/>`
  }

  return svg(
    BAR_WIDTH,
    BAR_HEIGHT,
    `<rect x="0.75" y="0.75" width="${BAR_WIDTH - 1.5}" height="${BAR_HEIGHT - 1.5}" rx="${(BAR_HEIGHT - 1.5) / 2}" fill="none" stroke="${VIOLET}" stroke-width="1.5"/>` +
      `<clipPath id="frame"><rect x="${pad - 1}" y="${pad - 1}" width="${BAR_WIDTH - 2 * pad + 2}" height="${BAR_HEIGHT - 2 * pad + 2}" rx="${(BAR_HEIGHT - 2 * pad + 2) / 2}"/></clipPath>` +
      `<g clip-path="url(#frame)">${segments}</g>`,
  )
}

export const BADGE_HEIGHT = 18

export const badgeWidth = (label: string): number => Math.round(16 + label.length * 6.3)

const escaped = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/** A rounded badge: a `Text` only has rectangular grounds. */
export const badge = (label: string, color: string = VIOLET): string => {
  const width = badgeWidth(label)

  return svg(
    width,
    BADGE_HEIGHT,
    `<rect width="${width}" height="${BADGE_HEIGHT}" rx="9" fill="${color}" fill-opacity="0.18"/>` +
      `<rect x="0.5" y="0.5" width="${width - 1}" height="${BADGE_HEIGHT - 1}" rx="8.5" fill="none" stroke="${color}" stroke-opacity="0.55"/>` +
      `<text x="${width / 2}" y="12.5" text-anchor="middle" font-family="-apple-system, system-ui, sans-serif" font-size="11" font-weight="600" fill="${color}">${escaped(label)}</text>`,
  )
}

/** A color at an opacity, for a ground tinted with the hue of its border. */
export const tint = (hex: string, alpha: number): string => {
  const value = parseInt(hex.slice(1), 16)

  return `rgba(${value >> 16}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
}

export const RING_SIZE = 14
const RING_LENGTH = (2 * Math.PI * 5).toFixed(2)

/**
 * The loader: a ring that fills over the period of the timer. `since` names
 * the read it counts from, so a new read draws a new ring, which starts empty.
 */
export const ring = (periodMs: number, since: number): string =>
  svg(
    RING_SIZE,
    RING_SIZE,
    `<g id="read-${since}"><circle cx="7" cy="7" r="5" fill="none" stroke="${VIOLET}" stroke-opacity="0.22" stroke-width="2"/>` +
      `<circle cx="7" cy="7" r="5" fill="none" stroke="${VIOLET}" stroke-width="2" stroke-linecap="round" transform="rotate(-90 7 7)" stroke-dasharray="${RING_LENGTH}" stroke-dashoffset="${RING_LENGTH}">` +
      `<animate attributeName="stroke-dashoffset" from="${RING_LENGTH}" to="0" dur="${periodMs / 1000}s" repeatCount="indefinite"/></circle></g>`,
  )
