import { useState } from 'react'
import { Plus, Search, Shapes, Trash2 } from 'lucide-react'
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
import { useArtifacts, useProjectArtifacts } from '../../../state/artifacts.queries'
import { useArtifactsStore } from '../../../state/artifacts.store'
import { DAY_TICK_MS, SHELF_FILTERS } from './ArtifactsView.constants'
import styles from './ArtifactsView.module.scss'
import { byDay, shownCards } from './ArtifactsView.utils'
import { Shelf } from './parts/Shelf'
import { TrashShelf } from './parts/TrashShelf'

/**
 * Артефакты проекта (ADR 0278, 0282) - страницы, которые ИИ сделал из его разговоров, полкой по дням:
 * поиск, доступ, место аккаунта (оно одно на все проекты). Нажатие открывает страницу здесь же, плитку можно унести в чат.
 */
export const ArtifactsView = () => {
  const { t } = useTranslation()
  const { data } = useArtifacts()
  const { items, trash, writings, isReady, projectPath, shelf } = useProjectArtifacts()
  const { filter, query } = shelf
  const { setFilter, setQuery } = useArtifactsStore()
  const [isAsking, setIsAsking] = useState(false)
  const now = useNow(true, DAY_TICK_MS)
  const words = useNearDays()
  const openAccount = useAccountLink()
  const all = data?.items ?? []
  const space = useArtifactSpace(all.reduce((sum, card) => sum + card.size, 0))
  // Среди всех: из уведомления открывают и страницу проекта, которого на этом компьютере нет.
  const opened = all.find((card) => card.id === shelf.openId && card.trashedAt === null)

  if (opened) return <ArtifactPage card={opened} />

  const isTrash = filter === 'trash'
  const source = isTrash ? trash : items
  const cards = shownCards(source, filter, query, (card) => t(KIND_KEYS[kindOf(card.kind)]))
  const isEmpty = !isTrash && items.length === 0 && writings.length === 0
  const countOf = { all: items.length, private: 0, public: 0, trash: trash.length }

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
              items={SHELF_FILTERS.map((id) => ({
                id,
                label: t(`artifacts.filters.${id}`),
                count: countOf[id],
              }))}
              value={filter}
              onChange={(next) => setFilter(projectPath, next)}
            />
            <div className={styles.search}>
              <TextField
                label={t('artifacts.search')}
                hideLabel
                icon={Search}
                placeholder={t('artifacts.searchHint')}
                value={query}
                onChange={(next) => setQuery(projectPath, next)}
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
          {isEmpty && isReady && (
            <EmptyState
              icon={Shapes}
              title={t('artifacts.empty.title')}
              description={t('artifacts.empty.text')}
              action={newButton}
            />
          )}
          {!isTrash && !isEmpty && <Shelf days={byDay(cards, now, words)} writings={writings} />}
          {isTrash && trash.length === 0 && (
            <EmptyState icon={Trash2} title={t('artifacts.trash.none')} />
          )}
          {isTrash && cards.length > 0 && <TrashShelf cards={cards} trash={trash} now={now} />}
          {source.length > 0 && cards.length === 0 && (
            <EmptyState icon={Search} title={t('artifacts.nothing')} />
          )}
        </div>
      </div>
      {isAsking && <NewArtifactModal onClose={() => setIsAsking(false)} />}
    </div>
  )
}
