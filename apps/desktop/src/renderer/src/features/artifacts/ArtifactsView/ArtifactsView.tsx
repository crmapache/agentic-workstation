import { useState } from 'react'
import { Plus, Search, Shapes } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { Notice } from '@agentic-workstation/ui/Notice'
import { PageHeader } from '@agentic-workstation/ui/PageHeader'
import { Tabs } from '@agentic-workstation/ui/Tabs'
import { TextField } from '@agentic-workstation/ui/TextField'

import { KIND_KEYS } from '../artifacts.constants'
import { useNearDays, useArtifactSpace } from '../artifacts.hooks'
import { kindOf } from '../artifacts.utils'
import { ArtifactPage } from '../ArtifactPage/ArtifactPage'
import { NewArtifactModal } from '../NewArtifactModal/NewArtifactModal'
import { StorageMeter } from '../StorageMeter/StorageMeter'
import { useNow } from '../../../lib/now.hooks'
import { useAccountLink } from '../../../state/account-link.context'
import { spaceLevel } from '../../../state/account-space.utils'
import { useArtifacts } from '../../../state/artifacts.queries'
import { useArtifactsStore } from '../../../state/artifacts.store'
import { DAY_TICK_MS, ACCESS_FILTERS } from './ArtifactsView.constants'
import styles from './ArtifactsView.module.scss'
import { byDay, shownCards } from './ArtifactsView.utils'
import { Shelf } from './parts/Shelf'

/**
 * Артефакты (ADR 0278) - страницы, которые ИИ сделал из разговоров, полкой по дням: поиск, доступ,
 * место аккаунта. Нажатие открывает страницу здесь же, плитку можно унести в чат.
 */
export const ArtifactsView = () => {
  const { t } = useTranslation()
  const { data } = useArtifacts()
  const { openId, filter, query, setFilter, setQuery } = useArtifactsStore()
  const [isAsking, setIsAsking] = useState(false)
  const now = useNow(true, DAY_TICK_MS)
  const words = useNearDays()
  const openAccount = useAccountLink()
  const items = data?.items ?? []
  const writings = data?.writings ?? []
  const space = useArtifactSpace(items.reduce((sum, card) => sum + card.size, 0))
  const opened = items.find((card) => card.id === openId)

  if (opened) return <ArtifactPage card={opened} />

  const cards = shownCards(items, filter, query, (card) => t(KIND_KEYS[kindOf(card.kind)]))
  const isEmpty = items.length === 0 && writings.length === 0
  const countOf = { all: items.length, private: 0, public: 0 }

  for (const card of items) countOf[card.access] += 1

  const newButton = (
    <Button variant="primary" icon={Plus} onClick={() => setIsAsking(true)}>
      {t('artifacts.new.action')}
    </Button>
  )

  return (
    <div className={styles.view}>
      <PageHeader
        icon={Shapes}
        title={t('artifacts.title')}
        help={{
          label: t('artifacts.help.label'),
          title: t('artifacts.title'),
          text: t('artifacts.help.text'),
          closeLabel: t('common.close'),
        }}
        actions={
          <>
            {space && <StorageMeter space={space} />}
            {newButton}
          </>
        }
        toolbar={
          <>
            <Tabs
              label={t('artifacts.filter')}
              items={ACCESS_FILTERS.map((id) => ({
                id,
                label: t(`artifacts.filters.${id}`),
                count: countOf[id],
              }))}
              value={filter}
              onChange={setFilter}
            />
            <div className={styles.search}>
              <TextField
                label={t('artifacts.search')}
                hideLabel
                icon={Search}
                placeholder={t('artifacts.searchHint')}
                value={query}
                onChange={setQuery}
              />
            </div>
          </>
        }
      />
      <div className={styles.scroller}>
        <div className={styles.page}>
          {space && spaceLevel(space) === 'full' && (
            <Notice
              tone="warning"
              label={t('account.space.full')}
              actions={
                <Button size="sm" variant="tinted" onClick={openAccount}>
                  {t('artifacts.storage.free')}
                </Button>
              }>
              {t('artifacts.storage.full')}
            </Notice>
          )}
          {isEmpty && data?.isReady && (
            <EmptyState
              icon={Shapes}
              title={t('artifacts.empty.title')}
              description={t('artifacts.empty.text')}
              action={newButton}
            />
          )}
          {!isEmpty && <Shelf days={byDay(cards, now, words)} writings={writings} />}
          {items.length > 0 && cards.length === 0 && (
            <EmptyState icon={Search} title={t('artifacts.nothing')} />
          )}
        </div>
      </div>
      {isAsking && <NewArtifactModal onClose={() => setIsAsking(false)} />}
    </div>
  )
}
