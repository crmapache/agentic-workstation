import type { MouseEvent } from 'react'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import { ClosableTab } from '@amazing-ide/ui/ClosableTab'

import { PANEL_TAB_LOOKS, PANEL_TAB_ICON_SIZE } from '../ConversationTabs.constants'
import styles from '../ConversationTabs.module.scss'
import type { Drag, PanelStripTabProps } from '../ConversationTabs.types'
import { useScenarioTabLook } from '../../scenarios-tab.hooks'
import { usePanelTabActions } from '../../stats.queries'
import { useStatsStore } from '../../stats.store'
import { StatusDot } from '../../StatusDot/StatusDot'

/**
 * Вкладка панели в полосе - не разговор (статистика, сценарии, прогон): свой цвет и значок
 * (у сценариев - точка состояния прогонов), без переименования и меню. Тащится, как группа из одной вкладки;
 * место хранит главный процесс.
 */
export const PanelStripTab = ({
  tab,
  projectId,
  isActive,
  startsGroup,
  dragView,
  register,
  onPress,
  wasDragged,
}: PanelStripTabProps) => {
  const { t } = useTranslation()
  const { openPanelTab, closePanelTab } = usePanelTabActions()
  const setScreen = useStatsStore((store) => store.setScreen)
  const look = PANEL_TAB_LOOKS[tab.kind]
  const Icon = look.icon
  // Вкладки сценариев: точка состояния прогонов, у прогона - имя сценария.
  const scenario = useScenarioTabLook(projectId, tab)
  const label = scenario?.label ?? t(look.label)
  const drag: Drag = { kind: 'group', id: tab.id, groupId: tab.id }
  const isCarried = dragView.drag?.kind === 'group' && dragView.drag.id === tab.id
  const offset = isCarried ? dragView.offset : (dragView.shifts[tab.id] ?? null)

  const handleRef = useCallback(
    (node: HTMLDivElement | null) => register(tab.id, node),
    [register, tab.id],
  )

  const handleMouseDown = (event: MouseEvent<HTMLDivElement>) => onPress(event, drag, tab.id)

  const handleActivate = () => {
    if (!wasDragged()) void openPanelTab(projectId, tab.kind, tab.key)
  }

  // Закрытая и открытая снова - с обзора, как в ACC.
  const handleClose = () => {
    setScreen('overview')
    void closePanelTab(projectId, tab.id)
  }

  return (
    <ClosableTab
      ref={handleRef}
      width="grow"
      label={label}
      hint={label}
      active={isActive}
      closeLabel={t(look.close)}
      tone="panel"
      groupStart={startsGroup}
      lifted={isCarried}
      offset={offset}
      leading={
        scenario ? (
          <StatusDot status={scenario.dot} hint={scenario.hint} />
        ) : (
          <Icon className={styles.panelIcon} size={PANEL_TAB_ICON_SIZE} aria-hidden />
        )
      }
      onMouseDown={handleMouseDown}
      onActivate={handleActivate}
      onClose={handleClose}
    />
  )
}
