import type { TFunction } from 'i18next'

import type { SearchResult } from './SearchScreen.types'

/** Итог поиска одной строкой: сколько нашлось и где, или почему ничего. */
export const summaryOf = (t: TFunction, result: SearchResult): string => {
  if (result.kind === 'words') {
    const { data } = result

    if (data.failed) return t('search.failed')
    if (data.hits.length === 0) return t('search.nothing')

    const found = `${t('search.results', { count: data.total })} ${t('search.inConversations', {
      count: data.conversations,
    })}`

    return data.hits.length < data.total
      ? `${found} · ${t('search.showing', { shown: data.hits.length })}`
      : found
  }

  switch (result.data.status) {
    case 'found':
      return result.data.hits.length > 0
        ? t('search.places', { count: result.data.hits.length })
        : t('search.aiNothing')
    case 'cancelled':
      return t('search.cancelled')
    case 'failed':
      return [
        t(`search.aiFailures.${result.data.reason}`, { defaultValue: t('search.failed') }),
        result.data.detail,
      ]
        .filter(Boolean)
        .join(' ')
  }
}
