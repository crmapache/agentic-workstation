import { useTranslation } from 'react-i18next'

import { Card } from '@amazing-ide/ui/Card'

import { MODEL_PAINTS } from '../StatsOverview.constants'
import styles from '../StatsOverview.module.scss'
import type { OverviewPartProps } from '../StatsOverview.types'
import { money, duration, turnLength, groupThousands } from '../../stats-format.utils'
import { ShareBar } from './ShareBar'

/** Разговоры, ответы, средний ответ, самый долгий разговор, форки и модели долями с ценой. */
export const FactsTile = ({ overview }: OverviewPartProps) => {
  const { t } = useTranslation()
  const { facts, oneDay } = overview
  const rows = [
    { key: 'sessions', value: groupThousands(facts.sessions) },
    { key: 'replies', value: groupThousands(facts.turns) },
    {
      key: 'averageReply',
      value: facts.averageTurnMs === null ? '-' : turnLength(facts.averageTurnMs),
    },
    { key: 'longestSession', value: duration(facts.longestSessionMinutes) },
    { key: 'forks', value: groupThousands(facts.forks) },
    { key: 'deepestChain', value: String(facts.deepestChain) },
  ] as const
  const models = facts.models
    .slice(0, 3)
    .map((model) => `${model.name} ${Math.round(model.share * 100)}%`)
    .join(' · ')

  return (
    <Card size="sm" title={t('claudeCode.stats.facts.title')}>
      <div className={styles.body}>
        <div className={styles.facts}>
          {rows.map((row) => (
            <span key={row.key} className={styles.fact}>
              <span className={styles.factLabel}>{t(`claudeCode.stats.facts.${row.key}`)}</span>
              <span className={styles.factValue}>{row.value}</span>
            </span>
          ))}
        </div>
        <span
          className={styles.split}
          role="img"
          aria-label={t('claudeCode.stats.facts.modelsLabel')}>
          {facts.models.map((model, index) => (
            <ShareBar
              key={model.name}
              share={model.share}
              bare
              className={styles[`model${index % MODEL_PAINTS}`]}
            />
          ))}
        </span>
        <span className={styles.sentence}>
          {facts.models.length === 0
            ? t(oneDay ? 'claudeCode.stats.facts.noneToday' : 'claudeCode.stats.facts.noneRange')
            : t('claudeCode.stats.facts.models', { models, cost: money(facts.cost) })}
        </span>
      </div>
    </Card>
  )
}
