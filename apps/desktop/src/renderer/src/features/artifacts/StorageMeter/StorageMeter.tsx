import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { ProgressBar } from '@agentic-workstation/ui/ProgressBar'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import { useAccountLink } from '../../../state/account-link.context'
import { usedOf, spaceLabel, spaceLevel } from '../../../state/account-space.utils'
import styles from './StorageMeter.module.scss'
import type { StorageMeterProps } from './StorageMeter.types'

/** Сколько места аккаунта занято; нажатие ведёт туда, где его освобождают. */
export const StorageMeter = ({ space }: StorageMeterProps) => {
  const { t } = useTranslation()
  const openAccount = useAccountLink()
  const isTight = spaceLevel(space) !== 'ok'
  const count = t('account.space.of', {
    used: spaceLabel(usedOf(space)),
    limit: spaceLabel(space.limit),
  })

  return (
    <Tooltip label={t('artifacts.storage.open')}>
      <button
        type="button"
        className={clsx(styles.meter, isTight && styles.tight)}
        aria-label={t('artifacts.storage.label', { count })}
        onClick={openAccount}>
        <span className={styles.bar}>
          <ProgressBar
            label={count}
            value={Math.min(1, usedOf(space) / space.limit)}
            tone={isTight ? 'high' : 'accent'}
          />
        </span>
        <span className={styles.count}>{count}</span>
      </button>
    </Tooltip>
  )
}
