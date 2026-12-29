import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import type { AccountsState, ClaudeAccount } from '@shared/accounts'
import type { HistoryEntry } from '@shared/conversation'
import { isRecord } from '@shared/records'
import { sharedKeyIdOf } from '@shared/shared-account'

import type { JsonFile } from '../storage/json-file'
import type { ConversationRuntime } from '../agents/conversation/conversation-runtime'
import type { AcpLines } from '../sharing/guest/acp-lines'
import { handsCall } from '../sharing/guest/acp-lines'
import { SharedAccounts } from '../sharing/guest/shared-accounts'
import { openSharedAcp } from '../sharing/guest/shared-acp'
import type { HandsDesk } from '../sharing/hands/hands-desk'
import type { FileEdit } from '../sharing/hands/hands-files'
import { guestHarness } from '../sharing/harness/guest-harness'
import type { AcpCli, AcpAgent } from './acp-agent'
import { AcpCatalog } from './catalog/acp-catalog'
import type { AcpConnectors } from './conversation/acp-conversation'
import { acpOf } from './conversation/acp-conversation'
import type { AcpConfigOption } from './protocol/acp-types'

/** Чей разговор: id сессии → чужой аккаунт, на котором она живёт. */
type Places = Record<string, string>

export type StoredAcpSharing = { current: string; places: Places }

/** Процесс у хозяина чужого аккаунта и чем прибрать за ним здесь. */
export type RemoteAcp = AcpConnectors & {
  accountId: string
  lines: AcpLines
  release: () => void
}

type AcpSharingHost = {
  agent: AcpAgent
  root: string
  version: string
  cli: () => Promise<AcpCli | null>
  file: JsonFile<StoredAcpSharing>
  briefing: (projectPath: string) => string
  /** Аккаунт в работе другой: разговоры и меню - на нём. */
  switched: () => void
  /** Список чужих аккаунтов поменялся. */
  changedView: () => void
}

/**
 * Агент чужого аккаунта для ядра ACP: то же описание без того, что читается с диска агента, - он у
 * хозяина. Режим у хозяина - строгий: свободу человек дал здесь, и держат её ворота рук.
 */
const remoteAgent = (agent: AcpAgent): AcpAgent => {
  const {
    follow: _follow,
    historyTimes: _times,
    turnFailure: _failure,
    forget: _forget,
    notePlace: _place,
    usage: _usage,
    prepare: _prepare,
    ...rest
  } = agent

  return {
    ...rest,
    instructions: null,
    modeOf: (mode) => agent.modeOf(mode === 'plan' ? 'plan' : 'default'),
    ...(agent.title && { title: () => Promise.resolve(null) }),
  }
}

const parseStored = (value: unknown): StoredAcpSharing => {
  const { current, places } = isRecord(value) ? value : {}

  return {
    current: typeof current === 'string' && sharedKeyIdOf(current) !== null ? current : '',
    places: Object.fromEntries(
      Object.entries(isRecord(places) ? places : {}).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string',
      ),
    ),
  }
}

/** Общие аккаунты панели Kimi Code или Antigravity (ADR 0309). */
export class AcpSharing {
  /** Руки разговоров; ставит запуск службы общих аккаунтов. */
  desk: HandsDesk | null = null
  readonly accounts: SharedAccounts
  readonly agent: AcpAgent
  private readonly catalogs = new Map<string, AcpCatalog>()
  private seen = ''
  private state = ''

  private constructor(
    private readonly host: AcpSharingHost,
    private stored: StoredAcpSharing,
  ) {
    this.accounts = new SharedAccounts(host.agent.provider)
    this.agent = remoteAgent(host.agent)
  }

  static async load(host: AcpSharingHost): Promise<AcpSharing> {
    return new AcpSharing(host, parseStored(await host.file.read()))
  }

  /** Чужой аккаунт в работе; свой - пусто. */
  get current(): string {
    return this.stored.current
  }

  get rows(): ClaudeAccount[] {
    return this.accounts.rows
  }

  select(accountId: string): void {
    if (accountId === this.current) return
    if (accountId !== '' && !this.accounts.has(accountId)) return

    this.save({ current: accountId })
    this.host.switched()
  }

  /** Чужие ключи поменялись; убрали тот, что в работе, - работа на свой вход. */
  changed(): void {
    if (this.current !== '' && !this.accounts.has(this.current)) return this.select('')

    const view = JSON.stringify(this.rows)
    const state = this.rows.find(({ id }) => id === this.current)?.shared?.state ?? ''

    if (view !== this.seen) this.host.changedView()
    // Хозяин вышел на связь: меню моделей - его.
    if (state === 'online' && this.state !== 'online') this.host.switched()

    this.seen = view
    this.state = state
  }

  /** Разговор живёт у хозяина этого аккаунта: там его история, и продолжать его - там же. */
  notePlace(sessionId: string, accountId: string): void {
    if (accountId) this.save({ places: { ...this.stored.places, [sessionId]: accountId } })
  }

  /** Ветка живёт там же, где разговор, от которого она пошла. */
  inheritPlace(from: string, to: string): void {
    if (to) this.notePlace(to, this.stored.places[from] ?? '')
  }

  /**
   * Аккаунт разговора: начатый живёт, где начался, новый - на том, что в работе. Ключа больше нет -
   * продолжать негде: разговор начнётся заново на том, что в работе.
   */
  accountOf({ meta }: ConversationRuntime): string {
    if (!meta.sessionId) return this.current

    const place = this.stored.places[meta.sessionId] ?? ''

    return place === '' || this.accounts.has(place) ? place : this.current
  }

  /** Каталог, где живёт разговор; свой - null. */
  catalogFor(sessionId: string, projectPath: string): AcpCatalog | null {
    const accountId = this.stored.places[sessionId]

    return accountId ? this.catalogOf(accountId, projectPath) : null
  }

  /** Настройки агента у хозяина: меню моделей; хозяин не ответил или аккаунт уже другой - null. */
  async config(): Promise<readonly AcpConfigOption[] | null> {
    const { current } = this
    const { setup } = await this.catalogOf(current, '').probe()

    return current === this.current ? (setup?.configOptions ?? null) : null
  }

  /** Аккаунты панели: свой вход и чужие по ключам. */
  accountsWith(own: AccountsState): AccountsState {
    return {
      ...own,
      current: this.current,
      accounts: [...own.accounts, ...this.rows],
      // Кольца - лимиты своего входа: у хозяина чужого их не спросить.
      usage: this.current ? {} : own.usage,
    }
  }

  /** Прошлые разговоры: свои и те, что шли на чужом аккаунте в работе. */
  async historyWith(
    own: AcpCatalog,
    projectPath: string,
    open: ReadonlySet<string>,
  ): Promise<HistoryEntry[]> {
    const lists = await Promise.all([
      own.history(projectPath, open),
      this.current ? this.catalogOf(this.current, projectPath).history(projectPath, open) : [],
    ])

    return lists.flat().sort((a, b) => b.updatedAt - a.updatedAt)
  }

  /** Аккаунт в работе свой - null: процесс поднимается здесь. */
  remote(runtime: ConversationRuntime): Promise<RemoteAcp> | null {
    const accountId = this.accountOf(runtime)

    return accountId ? this.open(runtime, accountId) : null
  }

  async dispose(): Promise<void> {
    await Promise.all([...this.catalogs.values()].map((catalog) => catalog.dispose()))
  }

  /** Папка агента у хозяина - на проект, поэтому и каталог истории - на проект; пусто - проба моделей. */
  private catalogOf(accountId: string, projectPath: string): AcpCatalog {
    const key = JSON.stringify([accountId, projectPath])
    const known = this.catalogs.get(key)

    if (known) return known

    const catalog = new AcpCatalog({
      agent: this.agent,
      cli: this.host.cli,
      remote: () =>
        openSharedAcp((request, ports) => this.accounts.open(accountId, request, ports), {
          projectPath,
          chat: null,
        }),
      scratch: join(this.host.root, 'scratch'),
      version: this.host.version,
    })

    this.catalogs.set(key, catalog)

    return catalog
  }

  private async open(runtime: ConversationRuntime, accountId: string): Promise<RemoteAcp> {
    const { meta } = runtime
    const { provider } = this.host.agent

    if (!this.desk) throw new Error('Shared accounts are not ready yet.')

    const harness = await guestHarness(this.desk.dataDir, provider, meta.projectPath)
    let lines: AcpLines | null = null
    const { hands, launch, release } = await this.desk.take({
      conversationId: meta.id,
      projectPath: meta.projectPath,
      mode: () => runtime.meta.permissionMode,
      harness,
      ask: (tool, input) => askPerson(runtime, lines?.callOf(tool) ?? null, tool, input),
      onEdit: (tool, path, edit) => showEdit(runtime, lines?.callOf(tool) ?? null, path, edit),
    })

    launch.own({
      conversationId: meta.id,
      workDir: meta.projectPath,
      provider,
      guard: hands.gate.guard,
    })
    runtime.attachConnectors(launch)

    try {
      lines = openSharedAcp((request, ports) => this.accounts.open(accountId, request, ports), {
        projectPath: meta.projectPath,
        chat: { connectors: launch, harness, briefing: this.host.briefing(meta.projectPath) },
      })

      return { accountId, lines, launch, servers: namesOnly(launch.servers), release }
    } catch (error) {
      release()
      throw error
    }
  }

  private save(change: Partial<StoredAcpSharing>) {
    this.stored = { ...this.stored, ...change }
    this.host.file
      .write(this.stored)
      .catch((error: unknown) => console.warn('[acp] чужие аккаунты не записались:', error))
  }
}

/** Адреса и ключ шлюза серверам ставит хозяин - свои, туннелем; ленте нужны только имена. */
const namesOnly = (servers: readonly { name: string }[]): AcpConnectors['servers'] =>
  servers.map(({ name }) => ({ type: 'http' as const, name, url: '', headers: [] }))

/** Дифф для ленты и отката; пустой файл, который был, созданием не называется: откат стёр бы его. */
const diffOf = (path: string, { before, after }: FileEdit): object[] =>
  before === '' ? [] : [{ type: 'diff', path, oldText: before, newText: after }]

/** Что агент хочет поменять - карточке вопроса: до правки, с настоящим файлом. */
const proposedEdit = async (
  projectPath: string,
  tool: string,
  input: Record<string, unknown>,
): Promise<object[]> => {
  const { file_path: file, old_string: from, new_string: to, content } = input

  if (typeof file !== 'string') return []
  if (tool === 'Edit' && typeof from === 'string' && typeof to === 'string') {
    return diffOf(file, { before: from, after: to })
  }

  if (tool !== 'Write' || typeof content !== 'string') return []

  const before = await readFile(resolve(projectPath, file), 'utf8').catch(() => null)

  return diffOf(file, { before, after: content })
}

/** Файл изменён руками: у вызова в ленте - дифф целиком, по нему и откат. */
const showEdit = (
  runtime: ConversationRuntime,
  callId: string | null,
  path: string,
  edit: FileEdit,
): void => {
  const session = acpOf(runtime).live

  if (!session || !callId) return

  session.handleNotification('session/update', {
    sessionId: session.sessionId,
    update: {
      sessionUpdate: 'tool_call_update',
      toolCallId: callId,
      kind: 'edit',
      locations: [{ path }],
      content: diffOf(path, edit),
    },
  })
}

let asked = 0

/**
 * Вопрос ворот рук - карточкой в чате, как вопрос самого агента: с настоящим входом вызова. Разговор уже
 * не на этом процессе - отказ.
 */
const askPerson = async (
  runtime: ConversationRuntime,
  callId: string | null,
  tool: string,
  input: Record<string, unknown>,
): Promise<boolean> => {
  const session = acpOf(runtime).live

  if (!session) return false

  asked += 1

  const call = {
    toolCallId: callId ?? `aw-hands-${asked}`,
    ...handsCall(tool, input),
    content: await proposedEdit(runtime.meta.projectPath, tool, input),
  }

  session.handleNotification('session/update', {
    sessionId: session.sessionId,
    update: { sessionUpdate: callId ? 'tool_call_update' : 'tool_call', ...call },
  })

  const reply = await session.handleRequest('session/request_permission', {
    sessionId: session.sessionId,
    toolCall: call,
    options: [
      { optionId: 'allow', name: 'Allow', kind: 'allow_once' },
      { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
    ],
  })
  const outcome = isRecord(reply) && isRecord(reply['outcome']) ? reply['outcome'] : {}

  return outcome['optionId'] === 'allow'
}
