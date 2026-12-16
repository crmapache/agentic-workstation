import { Library } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { Scenario } from '@shared/scenarios'

import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import type { ShelfMove } from '../scenarios-shelves.utils'
import type { ScenariosTabProps } from '../ScenariosView/ScenariosView.types'
import {
  useScenarioQueues,
  useScenarioShelves,
  useScenarioWritings,
} from '../../../state/scenarios.queries'
import { useLibraryActions } from './LibraryTab.hooks'
import styles from './LibraryTab.module.scss'
import { loadOf } from './LibraryTab.utils'
import { LibraryShelves } from './parts/LibraryShelves'
import { WritingNotice } from './parts/WritingNotice'

/**
 * Вкладка Library: две полки сценариев (Shelves в ACC) - проектная, что едет с репозиторием,
 * и личная, что идёт за человеком из проекта в проект. У строки - факты, идёт ли сценарий в
 * очередях проекта, его часы и действия; строки переставляются за ручку и между полками.
 * Над полками - сценарии, которые ИИ пишет в фоне (ADR 0213), плашками с отменой.
 */
export const LibraryTab = ({ project }: ScenariosTabProps) => {
  const { t } = useTranslation()
  const { data: view } = useScenarioShelves(project.id)
  const { data: queues } = useScenarioQueues()
  const library = useLibraryActions(project)
  const writings = (useScenarioWritings().data ?? []).filter(
    (writing) => writing.projectPath === project.rootPath,
  )

  if (!view) return <EmptyState icon={Library} title={t('scenarios.library.loading')} />

  const handleLoad = (scenario: Scenario) =>
    loadOf(queues?.queues ?? [], project.rootPath, scenario)

  const handlePlace = (move: ShelfMove) =>
    library.place(project.id, move.id, move.from, move.to, move.before)

  return (
    <>
      {writings.length > 0 && (
        <div className={styles.writings}>
          {writings.map((writing) => (
            <WritingNotice key={writing.id} writing={writing} />
          ))}
        </div>
      )}
      <LibraryShelves
        view={view}
        loadOf={handleLoad}
        actions={library.shelf}
        onPlace={handlePlace}
      />
      <ConfirmDialog
        cancelLabel={t('common.cancel')}
        open={library.doomed !== null}
        title={t('scenarios.library.confirmDelete.title')}
        subject={library.doomed?.name || undefined}
        note={t('scenarios.library.confirmDelete.note')}
        confirmLabel={t('scenarios.library.confirmDelete.submit')}
        onConfirm={library.confirmRemove}
        onClose={library.cancelRemove}
      />
    </>
  )
}
