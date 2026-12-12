import { useTranslation } from 'react-i18next'

import { HARNESS_KINDS } from '@shared/harness'

import { DropdownButton } from '@agentic-workstation/ui/DropdownButton'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { MenuSeparator } from '@agentic-workstation/ui/MenuSeparator'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import { GROUPINGS } from '../HarnessView.constants'
import styles from '../HarnessView.module.scss'
import { useHarnessStore } from '../../harness.store'
import type { HarnessGrouping } from '../../harness.types'

/**
 * Раскладка (уровнями или видами) и какие виды показывать - тихими кнопками у правого края
 * ряда вкладок. Видов не выбрано - видны все.
 */
export const ViewFilters = () => {
  const { t } = useTranslation()
  const grouping = useHarnessStore((store) => store.grouping)
  const kinds = useHarnessStore((store) => store.kinds)
  const setGrouping = useHarnessStore((store) => store.setGrouping)
  const toggleKind = useHarnessStore((store) => store.toggleKind)
  const clearKinds = useHarnessStore((store) => store.clearKinds)
  const groupMenu = usePopover()
  const kindMenu = usePopover()

  const handleGrouping = (next: HarnessGrouping) => {
    groupMenu.close()
    setGrouping(next)
  }

  return (
    <div className={styles.filters}>
      <DropdownButton
        {...kindMenu.triggerProps}
        size="sm"
        label={
          kinds.length ? t('harness.filter.some', { count: kinds.length }) : t('harness.filter.all')
        }
        menuLabel={t('harness.filter.label')}
      />
      <Popover {...kindMenu.popoverProps}>
        {kindMenu.isOpen && (
          <Menu label={t('harness.filter.label')} autoFocus>
            <MenuItem
              label={t('harness.filter.all')}
              selection="single"
              checked={kinds.length === 0}
              onSelect={clearKinds}
            />
            <MenuSeparator />
            {HARNESS_KINDS.map((kind) => (
              <MenuItem
                key={kind}
                label={t(`harness.kinds.${kind}`)}
                selection="multiple"
                checked={kinds.includes(kind)}
                onSelect={() => toggleKind(kind)}
              />
            ))}
          </Menu>
        )}
      </Popover>
      <DropdownButton
        {...groupMenu.triggerProps}
        size="sm"
        label={t(`harness.grouping.${grouping}`)}
        menuLabel={t('harness.grouping.label')}
      />
      <Popover {...groupMenu.popoverProps}>
        {groupMenu.isOpen && (
          <Menu label={t('harness.grouping.label')} autoFocus>
            {GROUPINGS.map((one) => (
              <MenuItem
                key={one}
                label={t(`harness.grouping.${one}`)}
                selection="single"
                checked={one === grouping}
                onSelect={() => handleGrouping(one)}
              />
            ))}
          </Menu>
        )}
      </Popover>
    </div>
  )
}
