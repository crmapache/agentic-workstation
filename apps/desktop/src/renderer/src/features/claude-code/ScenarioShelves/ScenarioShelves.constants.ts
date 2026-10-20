import type { ParseKeys } from 'i18next'

import type { ScenarioScope } from '@shared/claude-scenarios'

/** Тип данных перетаскивания: чужое (файлы из Finder) полки не принимают. */
export const DRAG_TYPE = 'application/x-amazing-ide-scenario'

/**
 * Прозрачная точка вместо системной картинки переноса: за рукой едет своя копия строки
 * (LiftedRow), а системный снимок, сделанный в начале жеста, не перекрасить в чужую полку.
 */
export const BLANK_DRAG_IMAGE =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

/** Иконки строки - ростом с маленький контрол без полей. */
export const ROW_ICON_SIZE = 14

/** Сколько идущих прогонов строка называет поимённо; остальные - счётом рядом. */
export const ROW_RUNS_SHOWN = 2

/** Слова каждой полки: заголовок, что она значит, и пустая полка. */
export const SHELF_WORDS: Record<
  ScenarioScope,
  { label: ParseKeys; note: ParseKeys; empty: ParseKeys; emptyNote: ParseKeys }
> = {
  project: {
    label: 'claudeCode.scenarios.shelves.project',
    note: 'claudeCode.scenarios.shelves.projectNote',
    empty: 'claudeCode.scenarios.shelves.projectEmpty',
    emptyNote: 'claudeCode.scenarios.shelves.projectEmptyNote',
  },
  user: {
    label: 'claudeCode.scenarios.shelves.user',
    note: 'claudeCode.scenarios.shelves.userNote',
    empty: 'claudeCode.scenarios.shelves.userEmpty',
    emptyNote: 'claudeCode.scenarios.shelves.userEmptyNote',
  },
}
