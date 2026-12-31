import { isRecord } from '@shared/records'

import { CodexEnvironment, guestEnvironments } from './codex-environment'
import type { Verdict, LineFence } from './fence'
import { flag, pick, text, count, oneOf, texts, FenceError } from './fence'
import { translator } from './journal-tail'

export type CodexFencePlace = {
  /** Каталог читает историю без исполнителя команд. */
  hasHands: boolean
  /** Пустая папка хозяина, где стоит сам процесс. */
  hostDir: string
  /**
   * Пустая папка хозяина под проект гостя: Codex ведёт историю по папке, и у каждого проекта она
   * своя. Имя - хеш пути гостя.
   */
  dirFor: (guestDir: string) => string
  /** Папка ключа у хозяина: в ответах гость видит вместо неё «~». */
  root: string
}

const MODEL = text(200)

const PATH = text(4096)

const INSTRUCTIONS = text(400_000)

const THREAD = text(100)

const THREAD_CHOICES = {
  model: MODEL,
  approvalPolicy: oneOf('untrusted', 'on-request', 'never'),
  sandbox: oneOf('read-only', 'workspace-write', 'danger-full-access'),
  serviceTier: text(40),
  developerInstructions: INSTRUCTIONS,
  excludeTurns: flag,
}

const SANDBOX_POLICY = {
  type: oneOf('readOnly', 'workspaceWrite', 'dangerFullAccess'),
  networkAccess: flag,
  writableRoots: texts(32),
  excludeTmpdirEnvVar: flag,
  excludeSlashTmp: flag,
}

const PAGE = {
  threadId: THREAD,
  cursor: text(4096),
  limit: count,
  sortDirection: oneOf('asc', 'desc'),
}

/**
 * Ввод хода: слова и картинки внутри строки. Картинку или скилл по пути Codex прочитал бы с диска
 * хозяина, картинку по адресу - скачал бы от его имени.
 */
const inputItem = (item: unknown): object => {
  if (isRecord(item) && item['type'] === 'text' && typeof item['text'] === 'string') {
    return { type: 'text', text: item['text'], text_elements: [] }
  }

  const url = isRecord(item) && item['type'] === 'image' ? item['url'] : null

  if (typeof url === 'string' && /^data:image\/[a-z.+-]+;base64,/i.test(url)) {
    return { type: 'image', url }
  }

  throw new FenceError('Not allowed on a shared account: this kind of input')
}

const inputOf = (params: unknown): object[] => {
  const items = isRecord(params) ? params['input'] : null

  if (!Array.isArray(items)) throw new FenceError('A turn needs input')

  return items.map(inputItem)
}

/** Папки проектов гостя, чью историю он просит. */
const foldersOf = (params: unknown): string[] => {
  const { cwd } = pick(params, { cwd: texts(16) })

  if (!Array.isArray(cwd) || cwd.length === 0) throw new FenceError('A project folder is needed')

  return cwd as string[]
}

/** Режим совместной работы собирается заново: в settings бывают чужие поля. */
const collaborationOf = (params: unknown): Record<string, unknown> => {
  const mode = isRecord(params) ? params['collaborationMode'] : null

  if (!isRecord(mode)) return {}

  const settings = pick(mode['settings'], { model: MODEL, reasoning_effort: text(40) })

  return {
    collaborationMode: {
      ...pick(mode, { mode: oneOf('plan', 'default') }),
      settings: { reasoning_effort: null, ...settings, developer_instructions: null },
    },
  }
}

/** Что смотреть ревью: правки проекта гостя или его слова. */
const reviewTarget = (params: unknown): object => {
  const target = isRecord(params) ? params['target'] : null
  const kept = pick(target, {
    type: oneOf('uncommittedChanges', 'custom'),
    instructions: INSTRUCTIONS,
  })

  if (kept['type'] === undefined) throw new FenceError('A review needs a target')

  return kept
}

const policyOf = (params: unknown): Record<string, unknown> => {
  const policy = isRecord(params) ? params['sandboxPolicy'] : null

  return isRecord(policy) ? { sandboxPolicy: pick(policy, SANDBOX_POLICY) } : {}
}

/** Уведомления процесса, которые говорят о входе хозяина: гостю - только лимиты. */
const isPrivate = (method: string): boolean =>
  method.startsWith('account/') && method !== 'account/rateLimits/updated'

/**
 * Забор `codex app-server` у хозяина (ADR 0309). Протокол умеет читать файлы и запускать команды там,
 * где стоит процесс, поэтому гостю открыты только методы из списка, и каждый - только со своими
 * полями. Хозяин выбирает окружение гостя в самом thread/start, а после thread/resume и thread/fork
 * отдельной просьбой thread/settings/update. Ход наследует окружение потока. Второй ряд обороны -
 * environments.toml без местного окружения и песочница процесса.
 */
export const codexFence = (
  place: CodexFencePlace,
): LineFence & { translate: (text: string) => string } => {
  /**
   * Папки хозяина, за которыми стоят проекты гостя: в ответах он видит свои пути - по ним его IDE
   * узнаёт проект.
   */
  const projects = new Map<string, string>()
  const translate = (text: string): string =>
    translator([
      ...[...projects].map(([from, to]) => ({ from, to })),
      { from: place.root, to: '~' },
    ])(text)
  const hostDirOf = (guestDir: string): string => {
    const dir = place.dirFor(guestDir)

    projects.set(dir, guestDir)

    return dir
  }
  const environment = place.hasHands ? new CodexEnvironment() : null
  /** Место потока: процессу - пустая папка хозяина, командам и файлам - папка у гостя. */
  const handsOf = (params: unknown, restoreId?: number): object => {
    const { cwd } = pick(params, { cwd: PATH })

    if (typeof cwd !== 'string' || cwd === '') throw new FenceError('A project folder is needed')

    const host = hostDirOf(cwd)

    if (restoreId === undefined) return { cwd: host, environments: guestEnvironments(cwd) }

    environment?.remember(restoreId, cwd)

    return { cwd: host }
  }
  const allowed: Record<string, (params: unknown, id: number) => object> = {
    initialize: (params) => ({
      clientInfo: pick(isRecord(params) ? params['clientInfo'] : null, {
        name: text(80),
        title: text(80),
        version: text(40),
      }),
      capabilities: { experimentalApi: true },
    }),
    'account/rateLimits/read': () => ({}),
    'model/list': (params) =>
      pick(params, { cursor: text(4096), limit: count, includeHidden: flag }),
    'config/read': () => ({ cwd: place.hostDir }),
    'config/mcpServer/reload': () => ({}),
    'skills/list': () => ({ cwds: [place.hostDir] }),
    'thread/start': (params) => ({ ...pick(params, THREAD_CHOICES), ...handsOf(params) }),
    // Без папок список показал бы разговоры всех проектов гостя разом.
    'thread/list': (params) => ({
      ...pick(params, {
        cursor: text(4096),
        limit: count,
        sortKey: oneOf('created_at', 'updated_at'),
        sourceKinds: texts(16, 40),
      }),
      cwd: foldersOf(params).map(hostDirOf),
    }),
    'thread/resume': (params, id) => ({
      ...pick(params, { ...THREAD_CHOICES, threadId: THREAD }),
      ...handsOf(params, id),
    }),
    'thread/fork': (params, id) => ({
      ...pick(params, { ...THREAD_CHOICES, threadId: THREAD, lastTurnId: THREAD }),
      ...handsOf(params, id),
    }),
    'thread/read': (params) => pick(params, { threadId: THREAD, includeTurns: flag }),
    'thread/turns/list': (params) => pick(params, PAGE),
    'thread/name/set': (params) => pick(params, { threadId: THREAD, name: text(400) }),
    'thread/compact/start': (params) => pick(params, { threadId: THREAD }),
    'thread/delete': (params) => pick(params, { threadId: THREAD }),
    'thread/revert': (params) => pick(params, { threadId: THREAD, beforeTurnId: THREAD }),
    'review/start': (params) => ({
      ...pick(params, { threadId: THREAD, delivery: oneOf('inline') }),
      target: reviewTarget(params),
    }),
    'turn/interrupt': (params) => pick(params, { threadId: THREAD, turnId: THREAD }),
    'turn/steer': (params) => ({
      ...pick(params, { threadId: THREAD, expectedTurnId: THREAD, clientUserMessageId: THREAD }),
      input: inputOf(params),
    }),
    'turn/start': (params) => ({
      ...pick(params, {
        threadId: THREAD,
        clientUserMessageId: THREAD,
        approvalPolicy: THREAD_CHOICES.approvalPolicy,
        model: MODEL,
        effort: text(40),
        summary: oneOf('auto', 'concise', 'detailed', 'none'),
        serviceTier: text(40),
      }),
      ...policyOf(params),
      ...collaborationOf(params),
      input: inputOf(params),
    }),
  }

  const fromGuest = (message: Record<string, unknown>): Verdict => {
    const { id, method, params } = message

    // Ответ на вопрос процесса (разрешение, выбор): решает человек на стороне гостя.
    if (method === undefined) {
      if (typeof id !== 'number' && typeof id !== 'string') return { drop: true }
      if (isRecord(message['error'])) return { pass: { id, error: message['error'] } }

      return { pass: { id, result: message['result'] ?? {} } }
    }

    if (method === 'initialized') return { pass: { method } }
    // Уведомление без id: других у клиента нет. Строковые номера - у просьб самого хозяина.
    if (typeof id !== 'number') return { drop: true }

    if (typeof method !== 'string' || !Object.hasOwn(allowed, method)) {
      const name = typeof method === 'string' ? method.slice(0, 80) : ''

      return refusal(id, `Not allowed on a shared account: ${name}`)
    }

    try {
      return { pass: { id, method, params: allowed[method]?.(params, id) } }
    } catch (error) {
      if (error instanceof FenceError) return refusal(id, error.message)

      throw error
    }
  }

  return {
    translate,
    fromGuest,
    ...(environment && { onResponse: environment.onResponse }),
    refuse: ({ id }, message) => ({ id, error: { code: -32_000, message } }),
    startsTurn: ({ method }) =>
      method === 'turn/start' || method === 'review/start' || method === 'thread/compact/start',
    fromAgent: (message) =>
      typeof message['method'] === 'string' && isPrivate(message['method'])
        ? null
        : (JSON.parse(translate(JSON.stringify(message))) as object),
  }
}

const refusal = (id: number | string, message: string): Verdict => ({
  reply: { id, error: { code: -32_601, message } },
})
