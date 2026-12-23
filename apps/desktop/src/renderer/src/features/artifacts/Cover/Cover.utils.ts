import type { ArtifactCard } from '@shared/artifacts'

import { drawCover } from '@agentic-workstation/artifact-kit/draw/page'
import type { ArtifactDoc } from '@agentic-workstation/artifact-kit/schema/document'
import blocks from '@agentic-workstation/artifact-kit/styles/blocks.css?inline'
import charts from '@agentic-workstation/artifact-kit/styles/charts.css?inline'
import kit from '@agentic-workstation/artifact-kit/styles/kit.css?inline'
import page from '@agentic-workstation/artifact-kit/styles/page.css?inline'

import { paletteOf } from '../artifacts.utils'
import { isoDay } from '../../../lib/dates.utils'

/**
 * Ширина, на которой свёрстана страница: обложка рисует её целиком и уменьшает. Наследуемое сброшено:
 * обложка стоит в кнопке, и от неё странице доставалась бы середина строки.
 */
const FIT = `
:host { all: initial; display: block; }
.aw-page { position: absolute; inset: 0; overflow: hidden; min-height: 0; }
.aw-page .aw-sheet { width: 1160px; zoom: 1; transform-origin: 0 0; scale: calc(100cqw / 1160px); }
.aw-page .cover { padding: 46px 0 36px; }
`

let sheet: CSSStyleSheet | null = null

/** Стили кита - одни на все обложки: лист не копируется в каждую плитку. */
export const coverSheet = (): CSSStyleSheet => {
  if (!sheet) {
    sheet = new CSSStyleSheet()
    sheet.replaceSync([kit, charts, blocks, page, FIT].join('\n'))
  }

  return sheet
}

/**
 * Разметка обложки: шапка страницы и первые плитки. Чужой текст экранирует кит, скриптов в разметке
 * нет, а CSP окна их всё равно не пустил бы.
 */
export const coverHtml = (
  card: Pick<ArtifactCard, 'cover' | 'palette' | 'project' | 'changedAt'>,
): string => {
  const doc = card.cover as ArtifactDoc
  const palette = paletteOf(card.palette)
  const info = {
    palette,
    day: isoDay(card.changedAt),
    ...(card.project && { project: card.project }),
  }
  const kind = doc.kind ?? 'report'

  return `<div class="aw-page is-still" data-palette="${palette}" data-kind="${kind === 'article' ? 'article' : 'report'}"><div class="aw-sheet">${drawCover(doc, info)}</div></div>`
}
