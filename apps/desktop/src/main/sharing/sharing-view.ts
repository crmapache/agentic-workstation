import type {
  JoinedKey,
  SharedKey,
  ShareOffer,
  JoinedState,
  SharingView,
  SharedKeyState,
} from '@shared/sharing'

import type { GuestLinkState } from './link/guest-link'
import type { StoredSharedKey } from './store/sharing-state'
import type { SharingStore } from './store/sharing-store'

/** Живое состояние связи, которого нет в книге. */
export type SharingLinks = {
  isGuestOnline: (keyId: string) => boolean
  /** Связь по чужому ключу; нет её вовсе (секрет не открылся) - undefined. */
  linkState: (keyId: string) => GuestLinkState | undefined
}

const sharedState = (
  store: SharingStore,
  links: SharingLinks,
  key: StoredSharedKey,
): SharedKeyState => {
  if (store.isExpired(key)) return 'expired'
  if (key.paused) return 'paused'
  if (store.isSpent(key)) return 'spent'
  if (links.isGuestOnline(key.id)) return 'online'

  return key.guest ? 'offline' : 'waiting'
}

const joinedState = (state: GuestLinkState | undefined): JoinedState => {
  if (!state) return 'away'

  if (state.kind === 'refused') return state.reason
  if (state.kind === 'online' && state.status !== 'open') return state.status

  return state.kind
}

const sharedKey = (store: SharingStore, links: SharingLinks, key: StoredSharedKey): SharedKey => ({
  id: key.id,
  provider: key.provider,
  accountId: key.accountId,
  label: key.label,
  createdAt: key.createdAt,
  expiresAt: key.expiresAt,
  dailyTokens: key.dailyTokens,
  state: sharedState(store, links, key),
  replaced: key.replaced,
  guest: key.guest && { label: key.guest.label, since: key.guest.since },
  lastSeenAt: key.lastSeenAt,
  today: store.todayOf(key),
  month: store.monthOf(key),
  total: key.total,
})

/** Второй ключ того же хозяина на того же провайдера назывался бы как первый: у него номер. */
const numbered = (
  before: readonly { provider: string; hostLabel: string }[],
  provider: string,
  hostLabel: string,
): string => {
  const twins = before.filter((key) => key.provider === provider && key.hostLabel === hostLabel)

  return hostLabel && twins.length > 0 ? `${hostLabel} (${twins.length + 1})` : hostLabel
}

/** Чужие ключи - отдельно от вида: их спрашивает панель, чьи аккаунты сами входят в вид. */
export const joinedKeys = (store: SharingStore, links: SharingLinks): JoinedKey[] =>
  store.joined.map(({ id, provider, hostLabel, addedAt }, index) => ({
    id,
    provider,
    hostLabel: numbered(store.joined.slice(0, index), provider, hostLabel),
    addedAt,
    state: joinedState(links.linkState(id)),
  }))

/** Книга ключей и связь - видом для окна. Секретов и адресов в нём нет. */
export const sharingView = (
  store: SharingStore,
  links: SharingLinks,
  offers: ShareOffer[],
): SharingView => ({
  offers,
  keysKept: store.keysKept,
  shared: store.shared.map((key) => sharedKey(store, links, key)),
  joined: joinedKeys(store, links),
})
