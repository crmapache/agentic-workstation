import { useTranslation } from 'react-i18next'

import styles from '../ProjectOnlyCard.module.scss'
import type { HookMomentsProps } from '../ProjectOnlyCard.types'
import { eventLabel } from '../ProjectOnlyCard.utils'
import { HookCondition } from './HookCondition'

/** События скрипта: когда и на чём. Одно событие подряд называется один раз. */
export const HookMoments = ({ hooks }: HookMomentsProps) => {
  const { t } = useTranslation()

  return (
    <dl className={styles.moments}>
      {hooks.map((hook, index) => (
        <div key={hook.key} className={styles.moment}>
          <dt className={styles.event}>
            {hooks[index - 1]?.event === hook.event ? '' : eventLabel(hook.event, t)}
          </dt>
          <dd className={styles.condition}>
            <HookCondition matcher={hook.matcher} />
          </dd>
        </div>
      ))}
    </dl>
  )
}
