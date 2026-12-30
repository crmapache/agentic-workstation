import type { JoinedKey, SharedKey, ShareOffer } from '@shared/sharing'

export type IssueCardProps = { offers: readonly ShareOffer[] }

export type NewKeyProps = { value: string; label: string; onDone: () => void }

export type SharedKeysCardProps = {
  keys: readonly SharedKey[]
  offers: readonly ShareOffer[]
}

/** Расход по ключу; `key` у React - своё имя, поэтому ключ здесь - sharedKey. */
export type KeySpendingProps = { sharedKey: Pick<SharedKey, 'today' | 'month' | 'total'> }

export type JoinedCardProps = { keys: readonly JoinedKey[] }
