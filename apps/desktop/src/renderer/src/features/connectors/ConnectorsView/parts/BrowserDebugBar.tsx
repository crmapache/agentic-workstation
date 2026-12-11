import { X, RotateCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'
import { Section } from '@agentic-workstation/ui/Section'

import styles from '../ConnectorsView.module.scss'
import type { BrowserDebugBarProps } from '../ConnectorsView.types'
import { IS_MAC } from '../../../../lib/platform'
import { useConnectorActions } from '../../../../state/connectors.queries'
import { ConnectorsHelp } from './ConnectorsHelp'

/**
 * Плашка «started debugging this browser» (ADR 0180): браузеры с расширением строками - идёт ли
 * он без плашки или с ней, и кнопка перезапуска без неё. Пока браузер перезапускается, его
 * строка говорит, что происходит (на Windows - что сделать человеку), и даёт отмену; вышедший
 * браузер, который открывается снова, - строкой под списком. Сбой - красной строкой. Пока
 * браузеров нет, раздела нет.
 */
export const BrowserDebugBar = ({ debugBar }: BrowserDebugBarProps) => {
  const { t } = useTranslation()
  const actions = useConnectorActions()
  const { browsers, restart, failure } = debugBar

  if (!browsers.length && !restart && !failure) return null

  // Браузер не выйдет по просьбе IDE (Windows, или его уже просили): «ждём» значит «выйдите сами».
  const manual = IS_MAC ? 'manualMac' : 'manual'
  const step = restart?.manual && restart.step === 'waiting' ? manual : restart?.step
  const stepText =
    restart && step ? t(`connectors.browser.debugBar.step.${step}`, { name: restart.name }) : null
  const inRow = browsers.some(({ pid }) => pid === restart?.pid)
  const cancel =
    restart && restart.step !== 'opening' ? (
      <Button size="sm" icon={X} onClick={actions.cancelBrowserRestart}>
        {t('connectors.browser.debugBar.cancel')}
      </Button>
    ) : null

  return (
    <Section
      size="sm"
      title={t('connectors.browser.debugBar.title')}
      help={<ConnectorsHelp topic="debugBar" />}>
      <div className={styles.stack}>
        {browsers.length > 0 && (
          <div className={styles.toolList}>
            {browsers.map((browser) => {
              const restarting = browser.pid === restart?.pid

              return (
                <div key={browser.pid} className={styles.permissionRow}>
                  <div className={styles.permissionText}>
                    <span className={styles.factValue}>{browser.name}</span>
                    <span className={styles.factLabel}>
                      {restarting
                        ? stepText
                        : t(`connectors.browser.debugBar.${browser.quiet ? 'hidden' : 'shown'}`)}
                    </span>
                  </div>
                  {restarting && cancel}
                  {!restarting && browser.quiet && (
                    <Badge tone="success">{t('connectors.browser.debugBar.off')}</Badge>
                  )}
                  {!restarting && !browser.quiet && (
                    <Button
                      size="sm"
                      icon={RotateCw}
                      disabled={restart !== null}
                      onClick={() => actions.restartBrowser(browser.pid)}>
                      {t('connectors.browser.debugBar.restart')}
                    </Button>
                  )}
                </div>
              )
            })}
          </div>
        )}
        {restart && !inRow && (
          <div className={styles.buttons}>
            <p className={styles.hint}>{stepText}</p>
            {cancel}
          </div>
        )}
        {failure && (
          <p className={styles.failure}>
            {t(`connectors.browser.debugBar.failure.${failure.reason}`, { name: failure.name })}
          </p>
        )}
      </div>
    </Section>
  )
}
