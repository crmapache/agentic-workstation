import { createHash } from 'node:crypto'

import type { ModelInfo, Conversation } from '@shared/claude'

import type { Seen } from './conversation-diff'

/** Протокол приложения: растёт только с переменой, которую другая сторона не поймёт. */
export const PROTOCOL_VERSION = 1

/** Сообщение тяжелее кадра может прийти частями (см. agent/parts.ts). Пишется и в телефоне. */
export const CAP_PARTS = 'parts'

/** Открыть закрытый проект, не начиная в нём разговора. */
export const CAP_OPEN_BARE = 'openBare'

/** Писать главному потоку идущего прогона сценария (scenarioTell): телефон даёт поле, только если машина это умеет. */
export const CAP_TELL = 'tellHead'

/**
 * Имя проекта на проводе: хеш пути, а не путь. Где проект лежит на диске, наружу не
 * уходит даже внутри запечатанного тела. Открытый и закрытый - разными приставками, как
 * в ACC: ключ закрытого после открытия перестаёт что-либо значить.
 */
const keyOf = (prefix: string, rootPath: string): string =>
  `${prefix}${createHash('sha256').update(rootPath, 'utf8').digest('base64url').slice(0, 22)}`

export const openProjectKey = (rootPath: string): string => keyOf('p-', rootPath)

export const recentProjectKey = (rootPath: string): string => keyOf('r-', rootPath)

/** Что о разговоре знает мост: имя на проводе, номер журнала и последнее «что делает». */
export type LaneInfo = { wire: string; seq: number; seen: Seen | null }

export type InventoryInput = {
  projects: { rootPath: string; name: string }[]
  conversations: Conversation[]
  lane: (conversationId: string) => LaneInfo
  recents: { rootPath: string; name: string }[]
  models: ModelInfo[]
  prefs: { model: string; effort: string; mode: string }
  customModels: string[]
  now: number
}

const sessionOf = (meta: Conversation, lane: LaneInfo) => {
  const pending = meta.pending

  return {
    id: lane.wire,
    title: meta.title || 'New chat',
    groupId: meta.groupId,
    depth: meta.depth,
    titleSource: meta.titleSource,
    status: meta.status === 'idle' && !meta.backgroundWork ? 'idle' : 'running',
    awaitsYou: pending !== null,
    ...(pending && {
      awaits: ({ permission: 'perm', question: 'ask', plan: 'plan' } as const)[pending.kind],
    }),
    ...(lane.seen && lane.seen.changedAt > 0 && { since: lane.seen.changedAt }),
    worked: meta.outcome === 'done' || meta.outcome === 'error',
    crashed: meta.outcome === 'crashed',
    conversation: meta.sessionId,
    q: lane.seq,
  }
}

/**
 * Что есть на этой машине - открытые проекты с разговорами и недавние закрытые, - тем
 * видом, которым телефон рисует первый экран (RemoteAgent.inventoryBody в ACC). `at` -
 * часы этой машины: по ним телефон считает «работает · 2m 40s», а не по своим.
 */
export const inventoryBody = (input: InventoryInput) => ({
  p: PROTOCOL_VERSION,
  k: 'inventory',
  at: input.now,
  caps: [CAP_OPEN_BARE, CAP_PARTS, CAP_TELL],
  ...(input.models.length > 0 && {
    models: input.models.map((model) => ({
      value: model.value,
      label: model.displayName,
      description: model.description,
      resolved: model.value,
    })),
  }),
  prefs: input.prefs,
  customModels: input.customModels,
  voice: false,
  projects: input.projects.map((project) => ({
    key: openProjectKey(project.rootPath),
    name: project.name,
    sessions: input.conversations
      .filter((meta) => meta.projectPath === project.rootPath)
      .map((meta) => sessionOf(meta, input.lane(meta.id))),
  })),
  recents: input.recents.map((recent) => ({
    key: recentProjectKey(recent.rootPath),
    name: recent.name,
  })),
})
