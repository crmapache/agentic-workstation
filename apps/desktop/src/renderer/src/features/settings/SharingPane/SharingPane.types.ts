import type { JoinedKey, SharedKey, ShareOffer } from '@shared/sharing'

export type IssueCardProps = { offers: readonly ShareOffer[] }

export type NewKeyProps = { value: string; label: string; onDone: () => void }

export type SharedKeysCardProps = {
  keys: readonly SharedKey[]
  offers: readonly ShareOffer[]
}

export type JoinedCardProps = { keys: readonly JoinedKey[] }
