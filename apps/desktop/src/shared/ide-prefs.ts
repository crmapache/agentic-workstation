import type { ClockFormat } from './clock'
import { isClockFormat, DEFAULT_CLOCK_FORMAT } from './clock'
import type { EffortLevel } from './conversation'
import { ALL_EFFORT_LEVELS } from './conversation'
import { MODEL_NAME_PATTERN } from './panel-prefs'
import type { ProviderId } from './providers'
import { isUnattendedProviderId } from './providers'
import { isRecord } from './records'

/**
 * Настройки всей IDE без своей службы (Settings): то, что действует одинаково для всех
 * провайдеров и проектов (вставка в поле, сообщение коммита, возврат к чату после Computer Use). Владелец - главный процесс (`ide-prefs.json`), окну - событием.
 */

/** С какого числа строк вставка сворачивается в чип; 0 - никогда. */
export const DEFAULT_PASTE_COLLAPSE = 2

/** Потолок числа строк на диске: окно даёт набрать до 500, запас - на будущее окно. */
export const PASTE_COLLAPSE_LIMIT = 1000

/**
 * Порог сворачивания в окне (как в ACC): от двух - одна строка значила бы «сворачивать всё»; до
 * пятисот - больше уже не читают перед отправкой. «Никогда» - отдельный выбор, а не ноль на шкале.
 */
export const PASTE_COLLAPSE_MIN = 2
export const PASTE_COLLAPSE_MAX = 500

/**
 * Больше стольких символов вставка сворачивается всегда, что бы ни стояло в настройке: замер
 * ACC - на мегабайте в поле каждая буква идёт восьмую долю секунды.
 */
export const PASTE_ALWAYS_FOLDS_CHARS = 100_000

/**
 * Провайдер служебной работы с моделью и усилием. Пустая модель - своя у работы (у Claude Code
 * для сообщения коммита - Haiku), пустое усилие - как решит провайдер.
 */
export type AiChoice = { provider: ProviderId; model: string; effort: EffortLevel | '' }

/** Основной и до трёх запасных: дальше человек всё равно не станет ждать. */
export const AI_CHAIN_MAX = 4

/** Длиннее имя в комментарии не помещается - тот же предел, что у гостя. */
export const AUTHOR_NAME_MAX = 40

export type IdePrefs = {
  /** С какого числа строк вставка в поле разговора любого провайдера сворачивается в чип. */
  pasteCollapse: number
  /**
   * Кто пишет сообщение коммита у кнопки Commit and push - по порядку: не ответил первый
   * (лимит, нет CLI, ошибка) - спрашивается следующий. Всегда хотя бы один.
   */
  commitAi: AiChoice[]
  /**
   * Кто сортирует задачи группы трекера (ADR 0275) - такая же цепочка: основной и запасные.
   */
  trackerSortAi: AiChoice[]
  /**
   * Работа ИИ на компьютере кончилась - IDE выходит вперёд с её чатом (ADR 0130). Выключено -
   * окно остаётся, где было.
   */
  returnAfterComputer: boolean
  /** Записывать, что ИИ делает в браузере и на экране (ADR 0311): карточка с проигрывателем в чате. */
  recordWork: boolean
  /** Часы во всём окне и в уведомлениях: «2:05 PM» или «14:05» (ADR 0206). */
  clockFormat: ClockFormat
  /** Как человек подписан в комментариях к своим страницам (ADR 0278); пусто - имя из системы. */
  authorName: string
}

export type IdePrefsPatch = Partial<IdePrefs>

export const DEFAULT_IDE_PREFS: IdePrefs = {
  pasteCollapse: DEFAULT_PASTE_COLLAPSE,
  commitAi: [{ provider: 'claude', model: '', effort: '' }],
  // Порядок дел - суждение, а не пересказ: сильная модель с большим усилием, и ждут её в фоне.
  trackerSortAi: [{ provider: 'claude', model: 'opus', effort: 'xhigh' }],
  returnAfterComputer: true,
  recordWork: true,
  clockFormat: DEFAULT_CLOCK_FORMAT,
  authorName: '',
}

const lines = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? Math.min(value, PASTE_COLLAPSE_LIMIT)
    : undefined

/** Выбор провайдера из записи; негодный (Antigravity, чужое имя) - null, модель - только похожая на имя. */
const aiChoice = (value: unknown): AiChoice | null => {
  if (!isRecord(value) || !isUnattendedProviderId(value['provider'])) return null

  const model = typeof value['model'] === 'string' ? value['model'].trim() : ''
  const effort = ALL_EFFORT_LEVELS.find((level) => level === value['effort']) ?? ''

  return {
    provider: value['provider'],
    model: model && MODEL_NAME_PATTERN.test(model) ? model : '',
    effort,
  }
}

/**
 * Цепочка «основной и запасные» из записи (Commit and push, сортировка трекера, чтение календаря):
 * негодные звенья выпадают, лишние за AI_CHAIN_MAX - тоже; пустая или не список - undefined.
 */
export const parseAiChain = (value: unknown): AiChoice[] | undefined => {
  if (!Array.isArray(value)) return undefined

  const chain = value
    .map(aiChoice)
    .filter((choice) => choice !== null)
    .slice(0, AI_CHAIN_MAX)

  return chain.length > 0 ? chain : undefined
}

/** Настройки с диска или из окна поверх base: негодное поле остаётся прежним, а не ломает все. */
export const parseIdePrefs = (value: unknown, base: IdePrefs = DEFAULT_IDE_PREFS): IdePrefs => {
  const input = isRecord(value) ? value : {}

  return {
    pasteCollapse: lines(input['pasteCollapse']) ?? base.pasteCollapse,
    commitAi: parseAiChain(input['commitAi']) ?? base.commitAi,
    trackerSortAi: parseAiChain(input['trackerSortAi']) ?? base.trackerSortAi,
    returnAfterComputer:
      typeof input['returnAfterComputer'] === 'boolean'
        ? input['returnAfterComputer']
        : base.returnAfterComputer,
    recordWork: typeof input['recordWork'] === 'boolean' ? input['recordWork'] : base.recordWork,
    clockFormat: isClockFormat(input['clockFormat']) ? input['clockFormat'] : base.clockFormat,
    authorName:
      typeof input['authorName'] === 'string'
        ? input['authorName'].trim().slice(0, AUTHOR_NAME_MAX)
        : base.authorName,
  }
}

/**
 * До общих настроек сворачивание вставки жило в настройках панели Claude Code (claude.json,
 * prefs.pasteCollapse): переезжает оттуда. Нет его там - null.
 */
export const legacyIdePrefs = (claudeFile: unknown): IdePrefsPatch | null => {
  const prefs = isRecord(claudeFile) && isRecord(claudeFile['prefs']) ? claudeFile['prefs'] : {}
  const pasteCollapse = lines(prefs['pasteCollapse'])

  return pasteCollapse === undefined ? null : { pasteCollapse }
}
