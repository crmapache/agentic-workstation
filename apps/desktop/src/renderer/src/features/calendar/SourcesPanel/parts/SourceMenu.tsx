import { useState } from 'react'
import { X, Pencil, Trash2, Ellipsis, RefreshCw, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { isReading } from '@shared/calendar'

import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { MenuSeparator } from '@agentic-workstation/ui/MenuSeparator'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import type { SourceRowProps } from '../SourcesPanel.types'
import { useCalendarActions } from '../../calendar.actions'
import { useCalendarStore } from '../../calendar.store'
import { useSettingsSync } from '../../../../state/settings-sync.queries'

/**
 * «⋯» источника: прочитать сейчас или остановить, править, учитывать в накладках, удалить. Экран,
 * который ждёт человека (ADR 0177), можно и прочитать сразу, и перестать ждать. Источник ездит между
 * компьютерами (ADR 0280): об удалении со всех спрашивают, а неподключённый можно
 * только убрать отсюда.
 */
export const SourceMenu = ({ source }: Pick<SourceRowProps, 'source'>) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const edit = useCalendarStore((store) => store.edit)
  const { sync, cancel, patch, remove } = useCalendarActions()
  const label = t('calendar.sources.menu', { name: source.name })
  const busy = isReading(source.sync)
  const waits = source.sync.phase === 'away'
  const { isActive, groups } = useSettingsSync()
  const isShared = isActive && groups.calendar && !source.needsSetup
  const [isAsking, setIsAsking] = useState(false)

  const handle = (action: () => unknown) => () => {
    popover.close()
    void action()
  }
  const handleRemove = () => {
    setIsAsking(false)
    void remove(source.id)
  }

  return (
    <>
      <IconButton {...popover.triggerProps} icon={Ellipsis} label={label} size="sm" />
      <Popover {...popover.popoverProps}>
        {popover.isOpen && (
          <Menu label={label} autoFocus>
            {!source.needsSetup && (
              <>
                {busy ? (
                  <MenuItem
                    icon={X}
                    label={t('calendar.sources.stop')}
                    onSelect={handle(() => cancel(source.id))}
                  />
                ) : (
                  <MenuItem
                    icon={RefreshCw}
                    label={t('calendar.sources.sync')}
                    onSelect={handle(() => sync(source.id))}
                  />
                )}
                {waits && (
                  <MenuItem
                    icon={X}
                    label={t('calendar.sources.stopWaiting')}
                    onSelect={handle(() => cancel(source.id))}
                  />
                )}
                <MenuItem
                  icon={Pencil}
                  label={t('calendar.sources.edit')}
                  onSelect={handle(() => edit(source.id))}
                />
                <MenuItem
                  icon={TriangleAlert}
                  label={t('calendar.sources.countOverlaps')}
                  selection="multiple"
                  checked={source.inOverlaps}
                  onSelect={handle(() => patch(source.id, { inOverlaps: !source.inOverlaps }))}
                />
                <MenuSeparator />
              </>
            )}
            <MenuItem
              icon={Trash2}
              danger
              label={t(
                source.needsSetup ? 'calendar.sources.removeHere' : 'calendar.sources.remove',
              )}
              onSelect={handle(isShared ? () => setIsAsking(true) : handleRemove)}
            />
          </Menu>
        )}
      </Popover>
      <ConfirmDialog
        open={isAsking}
        title={t('calendar.sources.removeAll.title')}
        subject={source.name}
        note={t('calendar.sources.removeAll.note')}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('calendar.sources.remove')}
        onClose={() => setIsAsking(false)}
        onConfirm={handleRemove}
      />
    </>
  )
}
