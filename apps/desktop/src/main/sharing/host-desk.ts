import type { ProviderId } from '@shared/providers'
import { isRecord } from '@shared/records'
import type { ShareUsage } from '@shared/sharing'

import { FenceError } from './host/fence'
import { HostRefusal } from './host/host-refusal'
import type { KeyStatus } from './link/share-messages'
import type { StoredSharedKey } from './store/sharing-state'
import type { SharingStore } from './store/sharing-store'
import type { Channel } from './wire/channels'

/** Службы гостя, к которым ходит его агент у хозяина: исполнитель команд и шлюз коннекторов. */
export type GuestTarget = 'hands' | 'gateway'

/** Просьба гостя поднять агента: что в ней - проверяет рецепт провайдера. */
export type HostAgentStart = {
  key: StoredSharedKey
  channel: Channel
  request: Record<string, unknown>
  /** Канал к службе гостя для этого разговора. */
  tunnel: (target: GuestTarget) => Channel | null
  spend: (spent: ShareUsage) => void
  /** Почему модели сейчас нельзя работать: потолок дня исчерпан посреди разговора. */
  refusal: () => string | null
}

export type HostDeskDeps = {
  store: SharingStore
  /** Поднять агента провайдера на канале; не вышло - исключение. */
  startAgent: (start: HostAgentStart) => Promise<void> | void
  /** Кто сейчас в этом аккаунте; пусто - узнать не вышло. */
  whoIs?: ((provider: ProviderId, accountId: string) => Promise<string>) | undefined
  openTo: (keyId: string, request: Record<string, unknown>) => Channel | null
  changed: () => void
}

/** Столько процессов разом у одного ключа: вкладки гостя и его каталог, а не запас на всю машину. */
const AGENTS_MAX = 24

/** Дольше агент не поднимается: туннели и вход отвечают за секунды. */
const START_MS = 90_000

/** Видит гость строкой в ленте, как отказ своего провайдера. */
const SPENT = 'The daily limit of this shared account is used up. It resets tomorrow.'

const REPLACED =
  'Another account is signed in on the other computer now. Its owner has to allow this key again.'

const NOT_STARTED = 'The shared account did not start on the other computer.'

/** Гостю - только слова, написанные для него: в системной ошибке бывают пути хозяина. */
const reasonFor = (error: unknown): string =>
  error instanceof HostRefusal || error instanceof FenceError ? error.message : NOT_STARTED

const inTime = async (work: Promise<void>): Promise<void> => {
  let timer: NodeJS.Timeout | null = null
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new HostRefusal(NOT_STARTED)), START_MS)
  })

  try {
    await Promise.race([work, late])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** Агенты гостей у хозяина: кого пустить, сколько разом, чей аккаунт за ключом, когда гасить. */
export class HostDesk {
  private readonly open = new Map<string, Set<Channel>>()

  constructor(private readonly deps: HostDeskDeps) {}

  statusOf = (id: string): KeyStatus => {
    const key = this.deps.store.find(id)

    if (!key || key.paused) return 'paused'

    return this.deps.store.isSpent(key) ? 'spent' : 'open'
  }

  /** Гость просит агента. Каналов другого вида у хозяина нет. */
  opened = (id: string, channel: Channel, request: unknown): void => {
    const refused = this.whyNot(id)
    const session = isRecord(request) ? request['session'] : null

    if (refused) return channel.close({ reason: refused, code: null })

    if (!isRecord(request) || request['kind'] !== 'process' || typeof session !== 'string') {
      return channel.close({ reason: 'protocol', code: null })
    }

    const channels = this.open.get(id) ?? new Set<Channel>()

    if (channels.size >= AGENTS_MAX) return channel.close({ reason: 'too-many', code: null })

    channels.add(channel)
    this.open.set(id, channels)
    channel.whenClosed(() => channels.delete(channel))

    inTime(this.start(id, channel, request, session)).catch((error: unknown) => {
      console.warn('[sharing] агент для гостя не поднялся', error)
      channel.close({ reason: reasonFor(error), code: null })
    })
  }

  closeAll(id: string, reason: string): void {
    for (const channel of [...(this.open.get(id) ?? [])]) channel.close({ reason, code: null })
  }

  private whyNot(id: string): string | null {
    const { store } = this.deps
    const key = store.find(id)

    if (!key) return 'revoked'
    if (store.isExpired(key)) return 'expired'

    const status = this.statusOf(id)

    return status === 'open' ? null : status
  }

  private async start(
    id: string,
    channel: Channel,
    request: Record<string, unknown>,
    session: string,
  ): Promise<void> {
    await this.checkOwner(id)

    const key = this.deps.store.find(id)

    // Пока спрашивали, чей аккаунт, ключ могли отозвать или поставить на паузу.
    if (!key || !channel.isOpen) return

    await this.deps.startAgent({
      key,
      channel,
      request,
      tunnel: (target) =>
        channel.isOpen ? this.deps.openTo(id, { kind: 'tunnel', session, target }) : null,
      spend: (spent) => {
        this.deps.store.spend(id, spent)
        this.deps.changed()

        const now = this.deps.store.find(id)

        if (now && this.deps.store.isOverrun(now)) this.closeAll(id, 'spent')
      },
      refusal: () => {
        const refused = this.whyNot(id)

        return refused === 'spent' ? SPENT : refused && NOT_STARTED
      },
    })
  }

  /**
   * Делились человеком, а не строкой списка: в той же строке мог войти другой - рабочий вместо
   * личного. Тогда ключ встаёт на паузу, пока хозяин не решит заново.
   */
  private async checkOwner(id: string): Promise<void> {
    const { store, whoIs } = this.deps
    const asked = store.find(id)
    const who = asked && whoIs ? await whoIs(asked.provider, asked.accountId) : ''
    const key = store.find(id)

    if (!key || !who || who === key.who) return

    if (key.who === '') return store.patch(id, { who })

    store.patch(id, { paused: true, replaced: true })
    this.deps.changed()
    this.closeAll(id, REPLACED)
    throw new HostRefusal(REPLACED)
  }
}
