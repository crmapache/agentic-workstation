import { useTranslation } from 'react-i18next'

import type { ProviderId } from '@shared/providers'

import { DropdownButton } from '@agentic-workstation/ui/DropdownButton'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import type { ProviderPickerProps } from '../HarnessView.types'
import { useHarnessStore } from '../../harness.store'
import { countsByProvider } from '../../harness.utils'
import { useProviders } from '../../../../state/providers.queries'

/**
 * Чей харнесс показан: провайдер со счётом элементов, меню - остальные со своим счётом. Меню, а
 * не ряд вкладок: пять провайдеров с числами в узкой середине окна не помещаются, а меню
 * встаёт в ряд с раскладкой и фильтром при любой ширине. Есть установленные провайдеры и
 * Claude Code всегда - его папки читает и OpenCode.
 */
export const ProviderPicker = ({ items }: ProviderPickerProps) => {
  const { t } = useTranslation()
  const { data: providers } = useProviders()
  const provider = useHarnessStore((store) => store.provider)
  const setProvider = useHarnessStore((store) => store.setProvider)
  const popover = usePopover()
  const counts = countsByProvider(items)
  const shown = (providers ?? []).filter((one) => one.available || one.id === 'claude')
  const current = shown.find((one) => one.id === provider)

  const handlePick = (id: ProviderId) => {
    popover.close()
    setProvider(id)
  }

  return (
    <>
      <DropdownButton
        {...popover.triggerProps}
        size="sm"
        label={`${current?.label ?? provider} · ${counts[provider] ?? 0}`}
        menuLabel={t('harness.providers')}
      />
      <Popover {...popover.popoverProps}>
        {popover.isOpen && (
          <Menu label={t('harness.providers')} autoFocus>
            {shown.map((one) => (
              <MenuItem
                key={one.id}
                label={one.label}
                hint={String(counts[one.id] ?? 0)}
                selection="single"
                checked={one.id === provider}
                onSelect={() => handlePick(one.id)}
              />
            ))}
          </Menu>
        )}
      </Popover>
    </>
  )
}
