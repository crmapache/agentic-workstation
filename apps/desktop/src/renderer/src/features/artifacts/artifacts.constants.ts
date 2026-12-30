import type { ParseKeys } from 'i18next'

import type { ArtifactWritingFailure } from '@shared/artifacts'

import type { CanvasWidth } from '../../state/artifacts.store'
import type { ArtifactKind } from './artifacts.utils'

/** Вид страницы словом: на карточке в чате и в поиске. */
export const KIND_KEYS: Record<ArtifactKind, ParseKeys> = {
  canvas: 'artifacts.kinds.canvas',
  report: 'artifacts.kinds.report',
  plan: 'artifacts.kinds.plan',
  explainer: 'artifacts.kinds.explainer',
  article: 'artifacts.kinds.article',
  notes: 'artifacts.kinds.notes',
  design: 'artifacts.kinds.design',
  trip: 'artifacts.kinds.trip',
  reference: 'artifacts.kinds.reference',
}

/** Почему страница не написалась. */
export const WRITING_FAILURE_KEYS: Record<ArtifactWritingFailure['error'], ParseKeys> = {
  noProvider: 'artifacts.writing.noProvider',
  refused: 'artifacts.writing.refused',
  failed: 'artifacts.writing.failed',
}

/** Раскрытые карточки страниц в ленте чата - в localStorage окна. */
export const CARD_FOLD_STORAGE_KEY = 'agentic-workstation.artifacts.card-fold.v1'

/** Ширины холста в пикселях, как у проверки черновика; fit - по месту в окне. */
export const CANVAS_WIDTHS: readonly { id: CanvasWidth; label: ParseKeys; pixels: string }[] = [
  { id: 'fit', label: 'artifacts.canvas.widths.fit', pixels: '' },
  { id: 'desktop', label: 'artifacts.canvas.widths.desktop', pixels: '1440' },
  { id: 'tablet', label: 'artifacts.canvas.widths.tablet', pixels: '820' },
  { id: 'phone', label: 'artifacts.canvas.widths.phone', pixels: '390' },
]
