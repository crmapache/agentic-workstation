import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { ProgressBar } from '@agentic-workstation/ui/ProgressBar'

import styles from '../SettingsDialog.module.scss'
import type { UpdateOfferRowProps } from '../SettingsDialog.types'
import { useUpdateActions } from '../../../../state/updates.queries'
import { updateView } from '../../../../state/updates.utils'
import { SettingRow } from './SettingRow'

/**
 * Новая версия в Settings → Updates - теми же словами и кнопками, что уведомление в углу
 * (updateView): закрытое крестиком уведомление не отнимает кнопку «обновить» (ADR 0239). Пока
 * качается - полоса загрузки столбцом управления.
 */
export const UpdateOfferRow = ({ status }: UpdateOfferRowProps) => {
  const { t } = useTranslation()
  const { run } = useUpdateActions()
  const view = updateView(t, status)

  return (
    <SettingRow label={view.title} description={view.description}>
      {view.progress !== undefined && (
        <div className={styles.control}>
          <ProgressBar value={view.progress} label={view.title} />
        </div>
      )}
      {view.actions.map((action, index) => (
        <Button
          key={action.id}
          variant={index === 0 ? 'primary' : 'secondary'}
          size="sm"
          onClick={() => run(action.id)}>
          {action.label}
        </Button>
      ))}
    </SettingRow>
  )
}
