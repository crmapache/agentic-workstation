import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DropdownButton } from '@agentic-workstation/ui/DropdownButton'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import { momentLabel } from '../../../lib/dates.utils'
import { useArtifactVersions } from '../../../state/artifacts.queries'
import { useClockFormat } from '../../../state/ide-prefs.queries'
import { useNearDays } from '../../../state/near-days.hooks'
import type { VersionMenuProps } from './VersionMenu.types'

/**
 * Версии открытой страницы в шапке (ADR 0315): какую смотришь и какие есть. Выбор только показывает, а не
 * возвращает: сравнить с тем, что было, - не решение вернуть.
 */
export const VersionMenu = ({ card, version, onPick }: VersionMenuProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const words = useNearDays()
  const format = useClockFormat()
  const [now] = useState(Date.now)
  const { data: versions = [] } = useArtifactVersions(card)
  const viewed = versions.find((one) => one.id === version)
  const first = versions.at(-1)?.id

  if (!viewed) return null

  return (
    <>
      <DropdownButton
        {...popover.triggerProps}
        label={t('artifacts.versions.short', { number: viewed.number })}
        menuLabel={t('artifacts.versions.menu')}
      />
      <Popover {...popover.popoverProps} placement="anchorEnd">
        {popover.isOpen && (
          <Menu label={t('artifacts.versions.menu')} autoFocus>
            {versions.map(({ id, at, note, number, isShown }) => (
              <MenuItem
                key={id}
                label={t('artifacts.versions.row', {
                  number,
                  note:
                    note ||
                    t(id === first ? 'artifacts.versions.first' : 'artifacts.versions.noNote'),
                })}
                description={momentLabel(at, now, words, format)}
                hint={isShown ? t('artifacts.versions.current') : undefined}
                selection="single"
                checked={id === version}
                onSelect={() => onPick(isShown ? null : id)}
              />
            ))}
          </Menu>
        )}
      </Popover>
    </>
  )
}
