import { createHash } from 'node:crypto'

/**
 * Факты проекта для телефона - по белому списку (как RemoteFeed в ACC). Список
 * разрешающий: `init` в него не входит и не должен - он несёт рабочую папку, а путь
 * наружу не уходит. Пять лёгких фактов первого экрана (обзор всех проектов) уходят
 * каждому устройству на линии; тяжёлые - только тем, кто смотрит проект.
 */
export const PROJECT_FACTS: readonly string[] = [
  'project',
  'usage',
  'commandHints',
  'commands',
  'addedCommands',
  'files',
  'locale',
  'calmColors',
  'customModels',
  'mcpServers',
  'mcpActionResult',
  'plugins',
  'pluginActionResult',
  'marketplaces',
  'accounts',
  'accountOutcome',
  'scenarios',
  'scenarioQueue',
  'scenarioLive',
  'scenarioRun',
]

const OVERVIEW_FACTS: ReadonlySet<string> = new Set([
  'project',
  'scenarioLive',
  'locale',
  'calmColors',
  'customModels',
])

/** Список файлов на телефон - не больше этого: кадр релея 256 КБ, переросший выбрасывается целиком. */
export const PHONE_FILES_BUDGET = 48 * 1024

/** Сколько слотов памяти «что уже отправлено» держит один проект, прежде чем забыть всё. */
export const FACT_SLOTS = 512

/** Вид факта проекта по началу сообщения; не факт (или не из списка) - null. */
export const projectFact = (message: string): string | null =>
  PROJECT_FACTS.find((type) => message.startsWith(`{"type":"${type}"`)) ?? null

export const isOverview = (type: string): boolean => OVERVIEW_FACTS.has(type)

/** Сообщение про разговор, который смотрит устройство: точное совпадение id, с кавычками. */
export const wantedBy = (message: string, sessionId: string): boolean =>
  message.includes(`"sessionId":${JSON.stringify(sessionId)}`)

/** Факт, урезанный под телефон: длинный список файлов - головой, а не никак. */
export const forPhone = (type: string, message: string): string => {
  if (type !== 'files' || message.length <= PHONE_FILES_BUDGET) return message

  try {
    const { files } = JSON.parse(message) as { files?: unknown }
    const paths = Array.isArray(files)
      ? files.filter((path): path is string => typeof path === 'string')
      : []
    const kept: string[] = []
    let spent = 0

    for (const path of paths) {
      spent += path.length + 3

      if (spent > PHONE_FILES_BUDGET) break

      kept.push(path)
    }

    return JSON.stringify({ type: 'files', files: kept })
  } catch {
    return message
  }
}

/** Сколько прогонов помнить фактами на проект: телефон смотрит один, рядом - пара недавних. */
const RUN_SLOTS = 8

/**
 * Слот факта: вид, а у записи прогона - вид и id прогона (RemoteFeed.Outgoing.slot в ACC). Имя
 * - из разобранной записи, а не поиском подстроки: поле, добавленное выше id, иначе слило бы
 * все прогоны в один слот.
 */
export const factSlot = (type: string, message: string): string => {
  if (type !== 'scenarioRun') return type

  try {
    const { run } = JSON.parse(message) as { run?: { id?: unknown } }

    return typeof run?.id === 'string' ? `${type}\0${run.id}` : type
  } catch {
    return type
  }
}

/** Вид факта по слоту. */
export const slotType = (slot: string): string => slot.split('\0')[0] ?? slot

/** Забыть самые старые записи прогонов сверх потолка: Map помнит порядок вставки. */
export const keepRecentRuns = (kept: Map<string, string>): void => {
  const runs = [...kept.keys()].filter((slot) => slot.startsWith('scenarioRun\0'))

  for (const slot of runs.slice(0, Math.max(0, runs.length - RUN_SLOTS))) kept.delete(slot)
}

/** Отпечаток отправленного: длина и хеш, а не само сообщение - список файлов весит килобайты. */
export const factFingerprint = (message: string): string =>
  `${message.length}:${createHash('sha1').update(message).digest('base64')}`

/** Ключ памяти: адрес устройства и слот. */
export const factKey = (address: string, slot: string): string => `${address}\0${slot}`

export const factAddress = (key: string): string => key.slice(0, key.indexOf('\0'))

/**
 * Забыть, что слали устройствам, которым проект больше ничего не говорит, и всё разом,
 * если память переросла потолок: ошибка стоит одного повторного кадра, а не памяти.
 */
export const pruneFacts = (sent: Map<string, string>, told: ReadonlySet<string>): void => {
  for (const key of sent.keys()) if (!told.has(factAddress(key))) sent.delete(key)

  if (sent.size > FACT_SLOTS) sent.clear()
}
