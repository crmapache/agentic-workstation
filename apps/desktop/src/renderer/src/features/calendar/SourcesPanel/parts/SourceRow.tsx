import { clsx } from 'clsx'
import { useTranslation } from 'react-i18next'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { Button } from '@agentic-workstation/ui/Button'
import { Switch } from '@agentic-workstation/ui/Switch'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../SourcesPanel.module.scss'
import type { SourceRowProps } from '../SourcesPanel.types'
import { sourceStatus } from '../SourcesPanel.utils'
import { useCalendarActions } from '../../calendar.actions'
import { useCalendarStore } from '../../calendar.store'
import { momentLabel } from '../../../../lib/dates.utils'
import { useClockFormat } from '../../../../state/ide-prefs.queries'
import { SourceMenu } from './SourceMenu'

/**
 * Источник в списке: точка цвета, имя, что с синком, «показывать» и меню действий. Приехавший с другого
 * компьютера (ADR 0280) сначала подключают здесь.
 */
export const SourceRow = ({ source, now }: SourceRowProps) => {
  const clockFormat = useClockFormat()
  const { t } = useTranslation()
  const { patch } = useCalendarActions()
  const edit = useCalendarStore((store) => store.edit)
  const status = sourceStatus(source)
  const words = {
    today: t('calendar.days.today'),
    tomorrow: t('calendar.days.tomorrow'),
    yesterday: t('calendar.days.yesterday'),
  }
  const when =
    source.sync.lastOkAt === null ? '' : momentLabel(source.sync.lastOkAt, now, words, clockFormat)
  const text = t(status.key as never, { ...status.values, when })

  return (
    <li className={clsx(styles.row, !source.visible && styles.hidden)}>
      <span className={clsx(styles.dot, styles[`tone${source.color}`])} />
      <div className={styles.text}>
        <span className={styles.name} data-case={letterCase(source.name)}>
          {source.name}
        </span>
        <Tooltip label={source.needsSetup ? t('calendar.status.needsSetupHint') : text}>
          <span className={clsx(styles.status, styles[status.tone])}>{text}</span>
        </Tooltip>
      </div>
      {source.needsSetup ? (
        <Button
          size="sm"
          data-align-ignore="stands at the middle of both lines, not at the status"
          onClick={() => edit(source.id)}>
          {t('calendar.sources.connect')}
        </Button>
      ) : (
        <Switch
          label={t('calendar.sources.show', { name: source.name })}
          labelHidden
          checked={source.visible}
          onChange={(visible) => void patch(source.id, { visible })}
        />
      )}
      <SourceMenu source={source} />
    </li>
  )
}
