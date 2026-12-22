import { Globe } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import { useCalendarStore } from '../calendar.store'
import { TimeZonesPanel } from './parts/TimeZonesPanel'

/**
 * Кнопка Time zones в шапке календаря (ADR 0270): под ней часы выбранных поясов, время набирают в
 * любом - остальные показывают то же мгновение. Есть и без единого календаря: ей хватает часов. В
 * узком виде - одним значком: с подписью рядом с Sync она съела бы заголовок вида.
 */
export const TimeZones = () => {
  const { t } = useTranslation()
  const popover = usePopover()
  const narrow = useCalendarStore((store) => store.narrow)
  const title = t('calendar.timeZones.title')
  const trigger = { ...popover.triggerProps, icon: Globe, 'aria-haspopup': 'dialog' as const }

  return (
    <>
      {narrow ? (
        <IconButton {...trigger} size="md" label={title} />
      ) : (
        <Button {...trigger}>{title}</Button>
      )}
      <Popover {...popover.popoverProps} placement="anchorEnd">
        {popover.isOpen && <TimeZonesPanel onClose={popover.close} />}
      </Popover>
    </>
  )
}
