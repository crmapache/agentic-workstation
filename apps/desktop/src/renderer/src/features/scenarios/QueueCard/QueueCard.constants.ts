import type { RunSummary } from '@shared/scenario-runs'

/**
 * Потолок имени очереди - как у главного процесса (`scenarios:queue` режет rename до 200):
 * поле не даёт набрать то, что всё равно обрежут.
 */
export const QUEUE_NAME_MAX = 200

/** Иконка-метка «очередь встанет после этого» - ростом с мелкий текст строки. */
export const MARK_ICON_SIZE = 12

/** Строка «вне рабочих часов» сверяется с часами раз в минуту: «Today 10:00» к полуночи - «Tomorrow». */
export const REST_TICK_MS = 60_000

/**
 * Перечень провайдеров очереди через запятую («Claude Code, Codex» - элементы могут идти у
 * разных). Узкий стиль ставил бы между ними пробел.
 */
export const WORD_LIST = new Intl.ListFormat('en', { style: 'short', type: 'unit' })

/**
 * Пустая строка этапа ростом с текст: этапа ещё нет (прогон только поднимается), а строка уже
 * держит место, и дорога под ней не прыгает, когда этап появится.
 */
export const BLANK_LINE = ' '

/** Истории прогонов ещё нет: одна пустая на все карточки, а не новая на каждый рендер. */
export const NO_RUNS: readonly RunSummary[] = []
