import type { ReactNode } from 'react'

import type { AccountLoss, AccountState } from '@shared/account'
import type { CloudState } from '@shared/cloud'

/** Карточка, которой нужен весь аккаунт. */
export type AccountCardProps = { account: AccountState }

/** Карточка, которой нужно облако: синхронизация и ключ. */
export type CloudCardProps = { cloud: CloudState }

/** hasEmail - вошли по почте: только тогда ездят и настройки. */
export type SyncCardProps = CloudCardProps & { hasEmail?: boolean | undefined }

/** Карточка одного шага входа. */
export type StepCardProps<Kind extends AccountState['step']['kind']> = {
  step: Extract<AccountState['step'], { kind: Kind }>
}

export type SignInCardProps = {
  /** Почта, с которой здесь уже входили: после потери места её набирать не нужно. */
  email: string
}

export type StorageCardProps = { space: NonNullable<AccountState['info']>['space'] }

export type ComputersCardProps = { info: NonNullable<AccountState['info']> }

export type SignedInCardsProps = AccountCardProps & CloudCardProps

/** Карточка ключа: ввод другого ключа, пока почты нет, - кнопкой (action) и полем под ней. */
export type KeyCardProps = CloudCardProps & { action?: ReactNode; children?: ReactNode }

export type LossNoticeProps = { loss: AccountLoss }

/** Поле ключа с кнопкой: ответ - слова отказа или undefined, когда ключ принят. */
export type RecoveryKeyFormProps = {
  submitLabel: string
  onSubmit: (key: string) => Promise<string | undefined>
}
