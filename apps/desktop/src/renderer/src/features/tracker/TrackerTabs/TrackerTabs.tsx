import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ClosableTab } from '@agentic-workstation/ui/ClosableTab'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import { useTrackerActions } from '../tracker.actions'
import { useTabRowDrag } from '../../../lib/tab-drag.hooks'
import { useWheelToSide } from '../../../lib/wheel-to-side.hooks'
import styles from './TrackerTabs.module.scss'
import type { TrackerTabsProps } from './TrackerTabs.types'
import { TabMenu } from './parts/TabMenu'
import { TrackerTab } from './parts/TrackerTab'

/**
 * Листы доски вкладками в шапке вида, со значком шаблона: перетаскиваются так же, как вкладки
 * проектов IDE, правой кнопкой - переименовать, сдвинуть, убрать в архив. «+» в конце ряда -
 * вкладка нового листа: на её месте выбирают шаблон, а имя дописывают прямо во вкладке (ADR 0289).
 */
export const TrackerTabs = ({
  lists,
  activeId,
  isDrafting,
  namingId,
  onActivate,
  onDraft,
  onCancelDraft,
  onNamed,
}: TrackerTabsProps) => {
  const { t } = useTranslation()
  const { apply } = useTrackerActions()
  const attachWheel = useWheelToSide()
  const [menu, setMenu] = useState<{ anchor: HTMLElement; id: string } | null>(null)
  const ids = lists.map((list) => list.id)
  const drag = useTabRowDrag(ids, async (id, beforeId) => {
    const { board } = await apply({ kind: 'list.move', id, beforeId })

    return board ? board.lists.map((list) => list.id) : null
  })
  const { view } = drag

  return (
    <div className={styles.tabs}>
      <div
        ref={attachWheel}
        role="tablist"
        aria-label={t('tracker.tabs.label')}
        className={styles.list}
        data-tab-row=""
        data-landing={drag.isLanding ? '' : undefined}>
        {lists.map((list) => (
          <TrackerTab
            key={list.id}
            list={list}
            active={list.id === activeId && !isDrafting}
            naming={list.id === namingId}
            lifted={view.draggedId === list.id}
            offset={view.draggedId === list.id ? view.offset : (view.shifts[list.id] ?? null)}
            register={drag.register}
            onPress={drag.onPress}
            onActivate={onActivate}
            onNamed={onNamed}
            onMenu={(anchor, id) => setMenu({ anchor, id })}
          />
        ))}
        {isDrafting && (
          <ClosableTab
            label={t('tracker.tabs.new')}
            active
            closable={lists.length > 0}
            closeLabel={t('common.close')}
            width="fit"
            onActivate={onDraft}
            onClose={onCancelDraft}
          />
        )}
      </div>
      {!isDrafting && (
        <IconButton icon={Plus} size="sm" label={t('tracker.tabs.new')} onClick={onDraft} />
      )}
      {menu && (
        <TabMenu listId={menu.id} anchor={menu.anchor} order={ids} onClose={() => setMenu(null)} />
      )}
    </div>
  )
}
