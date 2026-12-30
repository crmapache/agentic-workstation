import type { TFunction } from 'i18next'

import type { ProviderInfo } from '@shared/providers'
import type { ProviderId } from '@shared/providers'
import type { SharedKey, ShareOffer } from '@shared/sharing'

import type { TooltipRow } from '@agentic-workstation/ui/Tooltip.types'

import { monthDayLabel } from '../../../lib/dates.utils'
import { SPENDING_SPANS } from './SharingPane.constants'

const COMPACT = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

const EXACT = new Intl.NumberFormat('en-US')

export const tokensLabel = (tokens: number): string => COMPACT.format(tokens)

export const providerName = (
  providers: readonly Pick<ProviderInfo, 'id' | 'label'>[],
  id: ProviderId,
): string => providers.find((provider) => provider.id === id)?.label ?? id

/** Аккаунт в списке выбора и в строке ключа: провайдер и имя входа. */
export const offerValue = ({ provider, accountId }: Pick<ShareOffer, 'provider' | 'accountId'>) =>
  `${provider}/${accountId}`

export const accountName = (
  t: TFunction,
  offers: readonly ShareOffer[],
  key: Pick<ShareOffer, 'provider' | 'accountId'>,
): string =>
  offers.find((offer) => offerValue(offer) === offerValue(key))?.name ||
  t(key.accountId === '' ? 'sharing.defaultAccount' : 'sharing.goneAccount')

/** Расход ключа строками подсказки: точное число и сколько за ним ответов. */
export const spendingRows = (
  t: TFunction,
  key: Pick<SharedKey, 'today' | 'month' | 'total'>,
): TooltipRow[] =>
  SPENDING_SPANS.map((span) => ({
    key: span,
    label: t(`sharing.keys.spanNames.${span}`),
    value: EXACT.format(key[span].tokens),
    aside: t('sharing.keys.answers', { count: key[span].turns }),
  }))

/** Кто работает по ключу, каков потолок и до какого дня ключ живёт - одной строкой под именем. */
export const keyFacts = (t: TFunction, key: SharedKey, account: string): string =>
  key.replaced
    ? t('sharing.keys.replaced')
    : [
        account,
        key.guest?.label,
        key.dailyTokens !== null &&
          t('sharing.keys.limit', { tokens: tokensLabel(key.dailyTokens) }),
        key.expiresAt !== null && t('sharing.keys.until', { date: monthDayLabel(key.expiresAt) }),
        key.state !== 'online' &&
          key.lastSeenAt !== null &&
          t('sharing.keys.seen', { date: monthDayLabel(key.lastSeenAt) }),
      ]
        .filter(Boolean)
        .join(' · ')
