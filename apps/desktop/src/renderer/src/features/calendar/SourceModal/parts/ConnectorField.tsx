import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { ChoiceField } from '@agentic-workstation/ui/ChoiceField'

import styles from '../SourceModal.module.scss'
import type { SourceFieldsProps } from '../SourceModal.types'
import { CONNECTOR_KIND } from '../SourceModal.utils'
import { useConnectors } from '../../../../state/connectors.queries'
import { useLayoutStore } from '../../../../state/layout.store'

/**
 * Коннектор, через который читается источник: аккаунт Google Calendar, Browser или Computer;
 * screen - Computer запасного пути источника в браузере (ADR 0177). Один подходящий - выбран
 * сам; ни одного - кнопка на вид Connectors, где его подключают.
 */
export const ConnectorField = ({
  form,
  onChange,
  screen = false,
}: SourceFieldsProps & { screen?: boolean }) => {
  const { t } = useTranslation()
  const { data } = useConnectors()
  const words = screen ? 'ai-screen' : form.kind
  const kind = CONNECTOR_KIND[words]
  const value = screen ? form.screenConnectorId : form.connectorId
  const fitting = (data?.connectors ?? []).filter((one) => one.kind === kind)
  const [only] = fitting

  useEffect(() => {
    if (fitting.length === 1 && only && value !== only.id)
      onChange(screen ? { screenConnectorId: only.id } : { connectorId: only.id })
  }, [fitting.length, only, value, screen, onChange])

  if (fitting.length === 0) {
    return (
      <div className={styles.field}>
        <span className={styles.caption}>{t(`calendar.form.noConnector.${words}`)}</span>
        <div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => useLayoutStore.getState().showMainView('connectors')}>
            {t('calendar.form.openConnectors')}
          </Button>
        </div>
      </div>
    )
  }

  if (fitting.length === 1) return null

  return (
    <ChoiceField
      label={t(`calendar.form.connector.${words}`)}
      value={value}
      options={fitting.map((one) => ({
        value: one.id,
        label: one.account || one.label || one.serverName,
        description: one.enabled ? undefined : t('calendar.form.connectorOff'),
      }))}
      onPick={(connectorId) =>
        onChange(screen ? { screenConnectorId: connectorId } : { connectorId, calendarIds: [] })
      }
    />
  )
}
