import type { ArtifactCard } from '@shared/artifacts'

import { PALETTE_TONES } from '@agentic-workstation/artifact-kit/schema/palettes'
import type { Kind, Palette } from '@agentic-workstation/artifact-kit/schema/plain'
import { KINDS, PALETTES } from '@agentic-workstation/artifact-kit/schema/plain'

export const paletteOf = (value: string): Palette =>
  PALETTES.find((palette) => palette === value) ?? 'lavender'

export const kindOf = (value: string): Kind => KINDS.find((kind) => kind === value) ?? 'report'

/** Кружок палитры: один тон или, у смешанной, четыре долями. */
export const swatchOf = (palette: Palette): string => {
  const { mids } = PALETTE_TONES[palette]
  const step = 100 / mids.length

  return mids.length === 1
    ? (mids[0] ?? '')
    : `conic-gradient(${mids.map((color, i) => `${color} ${i * step}% ${(i + 1) * step}%`).join(', ')})`
}

export const paletteName = (palette: Palette): string => PALETTE_TONES[palette].name

/** Строка полки подходит под поиск: слова в любом порядке - в названии, виде или проекте. */
export const matches = (card: ArtifactCard, query: string, kindLabel: string): boolean => {
  const text = [card.title, kindLabel, card.project ?? ''].join(' ').toLowerCase()

  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word))
}

/** Адрес без https: его читают глазами и сверяют, а копируется он целиком. */
export const shortLink = (link: string): string => link.replace(/^https?:\/\//, '')
