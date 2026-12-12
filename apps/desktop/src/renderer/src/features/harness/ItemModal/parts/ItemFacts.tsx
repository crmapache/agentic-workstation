import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import styles from '../ItemModal.module.scss'
import type { ItemFactsProps } from '../ItemModal.types'
import { factsOf } from '../ItemModal.utils'
import { useProviders } from '../../../../state/providers.queries'

/** Сведения элемента столбиком: подпись тише сверху, значение целиком (путь переносится). */
export const ItemFacts = ({ item }: ItemFactsProps) => {
  const { t } = useTranslation()
  const { data: providers } = useProviders()

  return (
    <dl className={styles.facts}>
      {factsOf(item, providers ?? [], t).map((fact) => (
        <div key={fact.key} className={styles.fact}>
          <dt className={styles.factLabel}>{fact.label}</dt>
          <dd className={clsx(styles.factValue, fact.code && styles.code)}>{fact.value}</dd>
        </div>
      ))}
    </dl>
  )
}
