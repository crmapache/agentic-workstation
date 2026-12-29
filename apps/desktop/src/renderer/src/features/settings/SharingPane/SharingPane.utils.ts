import type { TFunction } from 'i18next'

import type { ProviderInfo } from '@shared/providers'
import type { ProviderId } from '@shared/providers'
import type { SharedKey, ShareOffer } from '@shared/sharing'

import { monthDayLabel } from '../../../lib/dates.utils'

const COMPACT = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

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

/** Потрачено сегодня: ответов ещё нет, а токены уже ушли - видны и они. */
const todayFact = (t: TFunction, { today }: SharedKey): string => {
  const tokens = tokensLabel(today.tokens)

  if (today.turns > 0) return t('sharing.keys.today', { count: today.turns, tokens })

  return today.tokens > 0 ? t('sharing.keys.todayTokens', { tokens }) : ''
}

/** Кто работает по ключу, сколько потратил и до какого дня ключ живёт - одной строкой под именем. */
export const keyFacts = (t: TFunction, key: SharedKey, account: string): string =>
  key.replaced
    ? t('sharing.keys.replaced')
    : [
        account,
        key.guest?.label,
        todayFact(t, key),
        key.total.tokens > key.today.tokens &&
          t('sharing.keys.total', { tokens: tokensLabel(key.total.tokens) }),
        key.dailyTokens !== null &&
          t('sharing.keys.limit', { tokens: tokensLabel(key.dailyTokens) }),
        key.expiresAt !== null && t('sharing.keys.until', { date: monthDayLabel(key.expiresAt) }),
        key.state !== 'online' &&
          key.lastSeenAt !== null &&
          t('sharing.keys.seen', { date: monthDayLabel(key.lastSeenAt) }),
      ]
        .filter(Boolean)
        .join(' · ')
