import type { MouseEvent } from 'react'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import { TRACKER_LIMITS } from '@shared/tracker'

import { ClosableTab } from '@agentic-workstation/ui/ClosableTab'
import { openWhenReleased } from '@agentic-workstation/ui/Popover.utils'
import { TabNameField } from '@agentic-workstation/ui/TabNameField'

import styles from '../TrackerTabs.module.scss'
import type { TrackerTabProps } from '../TrackerTabs.types'
import { TEMPLATE_ICONS } from '../../tracker.constants'

/**
 * Вкладка листа: значок шаблона и имя. Крестика нет - лист уходит в архив из меню. Имя нового листа
 * дописывают прямо здесь.
 */
export const TrackerTab = ({
  list,
  active,
  naming,
  lifted,
  offset,
  register,
  onPress,
  onActivate,
  onNamed,
  onMenu,
}: TrackerTabProps) => {
  const { t } = useTranslation()
  const { id } = list
  const Icon = TEMPLATE_ICONS[list.template]

  const handleRef = useCallback((node: HTMLDivElement | null) => register(id, node), [register, id])
  const handleContextMenu = (event: MouseEvent<HTMLDivElement>) => {
    event.preventDefault()

    const anchor = event.currentTarget

    openWhenReleased(event.nativeEvent, () => onMenu(anchor, id))
  }

  return (
    <ClosableTab
      ref={handleRef}
      label={list.title}
      active={active}
      closable={false}
      closeLabel={t('tracker.tabs.archive')}
      width="fit"
      leading={<Icon className={styles.templateIcon} aria-hidden />}
      editor={
        naming && (
          <TabNameField
            title={list.title}
            label={t('tracker.tabs.name')}
            maxLength={TRACKER_LIMITS.title}
            onDone={(title) => onNamed(id, title)}
          />
        )
      }
      lifted={lifted}
      offset={offset === null ? null : { x: offset, y: 0 }}
      onMouseDown={(event) => onPress(event, id)}
      onContextMenu={handleContextMenu}
      onActivate={() => onActivate(id)}
      onClose={() => undefined}
    />
  )
}
