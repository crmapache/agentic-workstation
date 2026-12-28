import { Archive, SquareKanban } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { PageHeader } from '@agentic-workstation/ui/PageHeader'

import { useTrackerStore } from '../tracker.store'
import { BoardStack } from '../BoardStack/BoardStack'
import { NewList } from '../NewList/NewList'
import { TrackerSearch } from '../TrackerSearch/TrackerSearch'
import { TrackerTabs } from '../TrackerTabs/TrackerTabs'
import { useCloudButton } from '../../../state/cloud-button.context'
import { useTrackerBoard } from '../../../state/tracker.queries'
import { useActiveProject } from '../../../state/workspace.queries'
import { useLists } from './TrackerView.hooks'
import styles from './TrackerView.module.scss'
import { TrackerModals } from './parts/TrackerModals'

/**
 * Трекер задач (ADR 0101, 0289) - вид середины окна: доска открытого проекта IDE. Листы - вкладки в
 * шапке, справа от них поиск по всей доске (ADR 0264), под ними открытый лист своим шаблоном:
 * недели или канбан. У каждого проекта IDE своя доска; она хранится шифром в облаке (ADR 0102),
 * значок облака - в шапке.
 */
export const TrackerView = () => {
  const { t } = useTranslation()
  const project = useActiveProject()
  const cloudButton = useCloudButton()
  const { data: board } = useTrackerBoard(project)
  const open = useTrackerStore((state) => state.open)
  const lists = useLists(project?.rootPath ?? null, board)
  const shown =
    project && lists.active && !lists.isDrafting
      ? { projectId: project.id, listId: lists.active.id }
      : null

  return (
    <div className={styles.view}>
      <PageHeader
        icon={SquareKanban}
        title={t('tracker.title')}
        help={{
          label: t('tracker.help.label'),
          title: t('tracker.help.title'),
          text: t('tracker.help.text'),
          closeLabel: t('common.close'),
        }}
        actions={
          project && (
            <div className={styles.actions}>
              {(board?.archived.length ?? 0) > 0 && (
                <IconButton
                  icon={Archive}
                  label={t('tracker.archive.title')}
                  onClick={() => open('archive')}
                />
              )}
              {cloudButton}
            </div>
          )
        }
        toolbar={
          project &&
          board &&
          lists.lists.length > 0 && (
            <>
              <TrackerTabs
                lists={lists.lists}
                activeId={lists.active?.id ?? null}
                isDrafting={lists.isDrafting}
                namingId={lists.namingId}
                onActivate={lists.activate}
                onDraft={lists.draft}
                onCancelDraft={lists.cancelDraft}
                onNamed={lists.name}
              />
              <TrackerSearch key={project.rootPath} project={project} board={board} />
            </>
          )
        }
      />
      {!project && (
        <div className={styles.empty}>
          <EmptyState icon={SquareKanban} title={t('tracker.empty.noProject')} />
        </div>
      )}
      {lists.isDrafting && <NewList onPick={(template) => void lists.create(template)} />}
      <BoardStack shown={shown} />
      {board && <TrackerModals board={board} />}
    </div>
  )
}
