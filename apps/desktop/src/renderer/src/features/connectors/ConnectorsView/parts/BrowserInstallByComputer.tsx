import { useState } from 'react'
import { MousePointerClick } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { isAvailableIn } from '@shared/connector-availability'
import { browserInstallPrompt } from '@shared/connectors'
import type { ProviderId } from '@shared/providers'

import { Button } from '@agentic-workstation/ui/Button'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import styles from '../ConnectorsView.module.scss'
import type { BrowserInstallByComputerProps } from '../ConnectorsView.types'
import { useConnectorsStore } from '../../connectors.store'
import { PROVIDER_ICONS, PROVIDER_LABEL_KEYS } from '../../../../lib/provider-panels.constants'
import { useChatStart } from '../../../../state/chat-start.hooks'
import { useChatTargets } from '../../../../state/chat-targets.hooks'
import { useConnectors } from '../../../../state/connectors.queries'

/**
 * «Install with Computer Use» в окне Browser Use (ADR 0216): ИИ выбранного провайдера ставит
 * расширение сам, руками Computer Use, а человек смотрит, как тот работает. Только когда Computer
 * Use подключён и включён; в проекте, где его нет, пункты меню погашены с причиной.
 */
export const BrowserInstallByComputer = ({ extensionDir }: BrowserInstallByComputerProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const connectors = useConnectors().data?.connectors ?? []
  const { targets } = useChatTargets()
  const { project, start } = useChatStart()
  const close = useConnectorsStore((state) => state.close)
  const [isFailed, setIsFailed] = useState(false)
  const computer = connectors.find((one) => one.kind === 'computer' && one.enabled)

  if (!computer) return null

  const isUsable = project !== null && isAvailableIn(computer.availability, project.rootPath)
  const blocked = !project
    ? t('connectors.browser.setup.byComputer.noProject')
    : !isUsable
      ? t('connectors.browser.setup.byComputer.notInProject')
      : null

  const handleStart = async (provider: ProviderId) => {
    popover.close()

    const isStarted = await start(provider, browserInstallPrompt(extensionDir))

    setIsFailed(!isStarted)

    // Окно коннектора закрывается: человек смотрит на чат и на свой экран, где работает ИИ.
    if (isStarted) close()
  }

  return (
    <>
      <div className={styles.buttons}>
        <Button {...popover.triggerProps} variant="tinted" size="sm" icon={MousePointerClick} menu>
          {t('connectors.browser.setup.byComputer.button')}
        </Button>
      </div>
      {isFailed && (
        <p className={styles.failure}>{t('connectors.browser.setup.byComputer.failed')}</p>
      )}
      <Popover {...popover.popoverProps}>
        {popover.isOpen && (
          <Menu label={t('connectors.browser.setup.byComputer.with')} autoFocus>
            {targets.map(({ provider, missing }) => (
              <MenuItem
                key={provider}
                icon={PROVIDER_ICONS[provider]}
                label={t(PROVIDER_LABEL_KEYS[provider])}
                description={blocked ?? (missing ? t('common.notInstalled') : undefined)}
                wrapDescription={blocked !== null}
                disabled={blocked !== null || missing}
                onSelect={() => void handleStart(provider)}
              />
            ))}
          </Menu>
        )}
      </Popover>
    </>
  )
}
