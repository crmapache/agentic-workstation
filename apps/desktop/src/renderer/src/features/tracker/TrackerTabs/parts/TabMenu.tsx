import { Pencil, Archive, ArrowLeft, ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { Popover } from '@agentic-workstation/ui/Popover'
import { useAnchoredPopover } from '@agentic-workstation/ui/Popover.hooks'

import type { TabMenuProps } from '../TrackerTabs.types'
import { useTrackerActions } from '../../tracker.actions'
import { useTrackerStore } from '../../tracker.store'

/**
 * Меню правой кнопки на вкладке листа: переименовать с описанием, сдвинуть на шаг,
 * убрать в архив (оттуда лист можно вернуть 30 дней).
 */
export const TabMenu = ({ listId, anchor, order, onClose }: TabMenuProps) => {
  const { t } = useTranslation()
  const { id, ref, onToggle } = useAnchoredPopover(anchor, onClose)
  const { apply } = useTrackerActions()
  const edit = useTrackerStore((state) => state.edit)
  const index = order.indexOf(listId)

  const run = (action: () => void) => {
    ref.current?.hidePopover()
    action()
  }
  // На шаг влево - перед соседом слева, вправо - перед тем, кто за соседом справа.
  const handleMove = (delta: -1 | 1) =>
    run(() => {
      const beforeId = delta < 0 ? (order[index - 1] ?? null) : (order[index + 2] ?? null)

      void apply({ kind: 'list.move', id: listId, beforeId })
    })

  return (
    <Popover id={id} ref={ref} onToggle={onToggle}>
      <Menu label={t('tracker.tabs.menu')} autoFocus>
        <MenuItem
          icon={Pencil}
          label={t('tracker.tabs.edit')}
          onSelect={() => run(() => edit({ kind: 'list', id: listId }))}
        />
        <MenuItem
          icon={ArrowLeft}
          label={t('tracker.tabs.moveLeft')}
          disabled={index <= 0}
          onSelect={() => handleMove(-1)}
        />
        <MenuItem
          icon={ArrowRight}
          label={t('tracker.tabs.moveRight')}
          disabled={index === order.length - 1}
          onSelect={() => handleMove(1)}
        />
        <MenuItem
          icon={Archive}
          danger
          label={t('tracker.tabs.archive')}
          onSelect={() => run(() => void apply({ kind: 'list.archive', id: listId }))}
        />
      </Menu>
    </Popover>
  )
}
