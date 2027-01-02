import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'

import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import { matcherGroups } from '../matcher.utils'
import styles from '../ProjectOnlyCard.module.scss'
import type { HookConditionProps } from '../ProjectOnlyCard.types'
import { serverLabel } from '../ProjectOnlyCard.utils'

/**
 * На чём срабатывает хук - именами инструментов, само правило - в подсказке: по ней видно, чего
 * слова не сказали. Правило, которое списком имён не сказать, стоит как есть.
 */
export const HookCondition = ({ matcher }: HookConditionProps) => {
  const { t } = useTranslation()
  const groups = matcherGroups(matcher)

  if (!groups) return <code className={styles.rule}>{matcher}</code>
  if (groups.length === 0) return <span>{t('harness.only.hooks.always')}</span>

  return (
    <Tooltip label={matcher} inline>
      <span>
        {groups.map(({ server, names }, index) => (
          <Fragment key={server}>
            {index > 0 && ' · '}
            {server && <span className={styles.server}>{serverLabel(server, t)}</span>}
            {server && names.length > 0 && ' '}
            {names.join(', ')}
          </Fragment>
        ))}
      </span>
    </Tooltip>
  )
}
