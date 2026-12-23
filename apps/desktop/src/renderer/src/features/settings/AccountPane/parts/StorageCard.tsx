import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Card } from '@agentic-workstation/ui/Card'
import { Disclosure } from '@agentic-workstation/ui/Disclosure'
import { ShareBar } from '@agentic-workstation/ui/ShareBar'

import styles from '../AccountPane.module.scss'
import type { StorageCardProps } from '../AccountPane.types'
import { usedOf, spaceLabel, spaceLevel } from '../../../../state/account-space.utils'
import { BigItems } from './BigItems'

/**
 * Место аккаунта полосой: что его занимает и сколько свободно. Числа - с сервера. Место кончается -
 * список крупного раскрыт сразу, в спокойное время он ждёт под строкой.
 */
export const StorageCard = ({ space }: StorageCardProps) => {
  const { t } = useTranslation()
  const used = usedOf(space)
  const [isOpen, setIsOpen] = useState(spaceLevel(space) !== 'ok')
  const parts = [
    { key: 'artifacts', value: space.artifacts, tone: 'chart1' },
    { key: 'files', value: space.files + space.reserved, tone: 'chart2' },
    { key: 'records', value: space.records, tone: 'chart3' },
    { key: 'free', value: Math.max(0, space.limit - used), tone: 'other' },
  ] as const
  const count = t('account.space.of', { used: spaceLabel(used), limit: spaceLabel(space.limit) })

  return (
    <Card title={t('account.space.title')} count={count}>
      <div className={styles.column}>
        <ShareBar
          label={count}
          legend
          segments={parts.map(({ key, value, tone }) => ({
            key,
            label: t(`account.space.${key}`),
            value,
            tone,
            valueLabel: spaceLabel(value),
          }))}
        />
        <Disclosure expanded={isOpen} onClick={() => setIsOpen((value) => !value)}>
          {t('account.big.title')}
        </Disclosure>
        {isOpen && <BigItems />}
      </div>
    </Card>
  )
}
