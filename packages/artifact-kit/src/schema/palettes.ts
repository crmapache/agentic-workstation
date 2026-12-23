import type { Palette } from './plain.ts'

/** Тона палитр: заливка и данные. Те же числа, что в styles/kit.css, - кружку выбора и обложке. */
export const PALETTE_TONES: Record<
  Palette,
  { name: string; soft: string; mids: readonly string[] }
> = {
  lavender: { name: 'Lavender', soft: '#e8e6fa', mids: ['#aaa4ea'] },
  sky: { name: 'Sky', soft: '#dcebf9', mids: ['#93bfe8'] },
  sage: { name: 'Sage', soft: '#dfeee2', mids: ['#97cba6'] },
  peach: { name: 'Peach', soft: '#fde8dc', mids: ['#f3b795'] },
  rose: { name: 'Rose', soft: '#fae3e9', mids: ['#eba9bb'] },
  butter: { name: 'Butter', soft: '#faf0cf', mids: ['#e7cd7c'] },
  mix: { name: 'Mix', soft: '#e8e6fa', mids: ['#a8a3ea', '#ecc677', '#86c0e0', '#ecaabc'] },
}
