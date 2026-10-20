/** Абзацы справки по порядку: что это, кто ведёт, два вида имён в промпте, очередь, часы, полки. */
export const HELP_ITEMS = ['what', 'head', 'slots', 'inputs', 'queue', 'schedule', 'kept'] as const

/** Как пишутся имена в промпте - образцами в справке (подставляются, а не переводятся). */
export const SLOT_SAMPLE = '[[name]]'

export const INPUT_SAMPLE = '{{name}}'

/** Между меню часов и минут. */
export const TIME_SEPARATOR = ':'

/** Как часто пересчитывать «next Mon 23:15, in 1h»: показание в минутах. */
export const DUE_TICK_MS = 30_000

/** Где открывается редактор сценария, только что написанного или пустого: имя и полка. */
export const EDIT_AT_FIRST = { part: 'name' } as const
