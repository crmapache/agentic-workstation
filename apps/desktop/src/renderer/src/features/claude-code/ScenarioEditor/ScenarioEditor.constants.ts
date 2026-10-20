import type { PermissionMode } from '@shared/claude'
import { MAX_CARD_RETRIES, MAX_STAGE_REPEAT } from '@shared/claude-scenarios'

/**
 * Режимы, которые сценарий даёт голове и карточкам, как в ACC: спрашивать, принимать правки,
 * план, без вопросов. Чужое значение из файла (auto) меню не теряет - оно встаёт своим пунктом.
 */
export const SCENARIO_MODES: readonly PermissionMode[] = [
  'default',
  'acceptEdits',
  'plan',
  'bypassPermissions',
]

/** Старое имя режима «спрашивать» в файлах сценариев: читается как default. */
export const LEGACY_DEFAULT_MODE = 'manual'

/** Вариант RUNS «по проходу на пункт списка» - последним, после чисел. */
export const PER_ITEM = 'each'

/** Числа проходов в RUNS: от одного до потолка. */
export const RUN_COUNTS: readonly number[] = Array.from(
  { length: MAX_STAGE_REPEAT },
  (_, index) => index + 1,
)

/** Сколько раз голова может вернуть карточку: от «никогда» до потолка. */
export const RETRY_COUNTS: readonly number[] = Array.from(
  { length: MAX_CARD_RETRIES + 1 },
  (_, index) => index,
)

/** Как пишется имя в промпте - в подсказках, а не в словаре: это синтаксис, его не переводят. */
export const NAME_SAMPLE = 'name'

/**
 * Хвост подложки промпта: перевод строки в конце блока своей строки не даёт, и подложка
 * отставала бы от поля на строку, стоит промпту кончиться переводом строки.
 */
export const BACKDROP_TAIL = '\n'

/** Глиф рядом с текстом (кнопка «добавить», строка отказа) - как --size-icon-sm. */
export const GLYPH_SIZE = 14

/** Глиф находки в оглавлении - мельче обычного: строка находки набрана кеглем xs. */
export const PROBLEM_ICON_SIZE = 12

/** Толщина линий глифов редактора - как у селекторов под полем ввода. */
export const ICON_STROKE_WIDTH = 1.75
