import type { LucideIcon } from 'lucide-react'
import {
  Bell,
  Play,
  Image,
  Quote,
  Shapes,
  Columns3,
  CalendarX2,
  SquareSlash,
  CalendarDays,
  SquareKanban,
  ClipboardList,
} from 'lucide-react'

import type { ChipKind } from '@shared/message-draft'

import type { FileIconKind } from '@agentic-workstation/ui/FileIcon.types'

import type { PathChipKind } from './draft.types'

/** Длиннее имя на чипе режется посередине, расширение остаётся видно. */
export const MAX_LABEL_LENGTH = 28

/** Сколько слов цитаты и вставки видно на чипе. */
export const QUOTE_PREVIEW_WORDS = 5
export const PASTE_PREVIEW_WORDS = 7

/** Сколько знаков заголовка карточки трекера, встречи и уведомления видно на чипе. */
export const CARD_LABEL_CHARS = 36

/** Потолок подписи вставки символами: одно «слово» бывает адресом без пробелов. */
export const PASTE_PREVIEW_CHARS = 40

/** Дальше этого вставку для подписи не смотрим: подпись строится на каждую перерисовку. */
export const PASTE_SCAN_CHARS = 300

/** Подсказка чипа - напоминание: несколько коротких строк. */
export const TITLE_LINES = 5
export const TITLE_LINE_CHARS = 70
export const QUOTE_TITLE_CHARS = 400

/**
 * Чипы с путём - иконкой типа файла (FileIcon), как в дереве и подсказке «@»: файл,
 * кусок файла из редактора, папка.
 */
export const CHIP_PATH_KINDS: Record<PathChipKind, FileIconKind> = {
  file: 'file',
  ref: 'file',
  dir: 'folder',
}

/**
 * Значок чипа без пути: картинка, команда, цитата, вставка, карточка (значок вида трекера), группа
 * трекера целиком - колонка (ADR 0230), накладка звонков, встреча - значок календаря,
 * уведомление - колокольчик, артефакт - фигуры его вида,
 * «продолжить» оборванную уходом IDE работу.
 */
export const CHIP_ICONS: Record<Exclude<ChipKind, PathChipKind>, LucideIcon> = {
  img: Image,
  cmd: SquareSlash,
  quote: Quote,
  paste: ClipboardList,
  card: SquareKanban,
  group: Columns3,
  overlap: CalendarX2,
  meeting: CalendarDays,
  notice: Bell,
  artifact: Shapes,
  continue: Play,
}

/**
 * Вложения, чей текст начинается заголовком: карточка и группа трекера, накладка звонков, встреча,
 * уведомление IDE. На чипе - заголовок, под курсором - начало текста.
 */
export const TITLED_CHIPS: readonly ChipKind[] = [
  'card',
  'group',
  'overlap',
  'meeting',
  'notice',
  'artifact',
]
