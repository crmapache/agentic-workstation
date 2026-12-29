import type { EffortLevel, PermissionMode } from '@shared/conversation'
import { isRecord } from '@shared/records'

import { pick, text, FenceError } from './host/fence'

/** Скилл или команда гостя: текст файла целиком. */
export type GuestText = { name: string; text: string }

export type GuestAgent = { name: string; description: string; prompt: string }

/** Как поднять Claude Code для гостя. Приходит с чужого компьютера - проверяется по полю. */
export type ClaudeRequest = {
  sessionId: string
  resume: boolean
  /** Ветка другого разговора, которая ещё не родилась: чья и по какую строку. */
  fork: { sourceSessionId: string; at: string } | null
  /** С какого байта журнала у хозяина гость ждёт новых строк. */
  journalFrom: number
  /** Папка проекта на компьютере гостя - только чтобы называть её в ответах. */
  guestDir: string
  model: string | null
  effort: EffortLevel | null
  permissionMode: PermissionMode
  contextWindow: number | null
  /** Указания IDE гостя и его инструкции: к системному промпту. */
  briefing: string
  skills: GuestText[]
  commands: GuestText[]
  agents: GuestAgent[]
}

/** Имя становится папкой у хозяина: ни точек, ни косых черт. */
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/

export const SESSION = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

const EFFORTS: readonly unknown[] = [
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  'ultracode',
]

const MODES: readonly unknown[] = [
  'default',
  'acceptEdits',
  'auto',
  'plan',
  'bypassPermissions',
  'readOnly',
]

const ITEMS_MAX = 500

const TEXT_MAX = 400_000

/** Всего текста харнеса: больше - последнее не едет. */
const TOTAL_MAX = 8 * 1024 * 1024

const named = (value: unknown): Record<string, unknown>[] =>
  (Array.isArray(value) ? value : [])
    .filter(isRecord)
    .filter(({ name }) => typeof name === 'string' && NAME.test(name))
    .slice(0, ITEMS_MAX)

const texts = (value: unknown, budget: { left: number }): GuestText[] =>
  named(value).flatMap(({ name, text: body }) => {
    if (typeof body !== 'string' || body.length > Math.min(TEXT_MAX, budget.left)) return []

    budget.left -= body.length

    return [{ name: name as string, text: body }]
  })

const forkOf = (value: unknown): ClaudeRequest['fork'] => {
  const { sourceSessionId, at } = isRecord(value) ? value : {}

  return typeof sourceSessionId === 'string' &&
    SESSION.test(sourceSessionId) &&
    typeof at === 'string' &&
    SESSION.test(at)
    ? { sourceSessionId, at }
    : null
}

export const parseClaudeRequest = (value: Record<string, unknown>): ClaudeRequest => {
  const { sessionId, guestDir, effort, permissionMode, contextWindow, journalFrom } = value

  if (typeof sessionId !== 'string' || !SESSION.test(sessionId)) {
    throw new FenceError('This version of the app cannot use the shared account.')
  }

  const kept = pick(value, { model: text(200), briefing: text(TEXT_MAX) })
  const budget = { left: TOTAL_MAX }

  return {
    sessionId,
    resume: value['resume'] === true,
    fork: forkOf(value['fork']),
    journalFrom: Number.isSafeInteger(journalFrom) ? Math.max(0, journalFrom as number) : 0,
    guestDir: typeof guestDir === 'string' ? guestDir.slice(0, 4096) : '',
    model:
      typeof kept['model'] === 'string' && /^[\w.[\]-]+$/.test(kept['model'])
        ? kept['model']
        : null,
    effort: EFFORTS.includes(effort) ? (effort as EffortLevel) : null,
    permissionMode: MODES.includes(permissionMode) ? (permissionMode as PermissionMode) : 'default',
    contextWindow:
      typeof contextWindow === 'number' && Number.isSafeInteger(contextWindow) && contextWindow > 0
        ? contextWindow
        : null,
    briefing: typeof kept['briefing'] === 'string' ? kept['briefing'] : '',
    skills: texts(value['skills'], budget),
    commands: texts(value['commands'], budget),
    agents: named(value['agents']).flatMap(({ name, description, prompt }) =>
      typeof description === 'string' && typeof prompt === 'string' && prompt.length <= TEXT_MAX
        ? [{ name: name as string, description: description.slice(0, 4000), prompt }]
        : [],
    ),
  }
}
