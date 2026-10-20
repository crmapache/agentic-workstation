import { Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Card } from '@amazing-ide/ui/Card'
import { Tooltip } from '@amazing-ide/ui/Tooltip'

import { INFO_ICON_SIZE } from '../StatsOverview.constants'
import styles from '../StatsOverview.module.scss'
import type { TokensCardProps } from '../StatsOverview.types'
import { tokensNote, averageBasis, tokenHourTip, dayTokensNote } from '../StatsOverview.utils'
import { tokenScale, tokenMillions } from '../../stats-format.utils'
import { MILLION } from '../../stats.constants'
import { StatsHourBars } from '../../StatsHourBars/StatsHourBars'
import { StatsLineChart } from '../../StatsLineChart/StatsLineChart'
import { scaleTop } from '../../StatsLineChart/StatsLineChart.utils'

/**
 * Токены из транскриптов CLI: на одном дне - по часам, на диапазоне - на день линией и
 * среднее с первого дня, который транскрипты знают. Откуда цифра - в подсказке у значка:
 * она больше того, что видела панель, потому что считает и субагентов.
 */
export const TokensCard = ({ overview, reading }: TokensCardProps) => {
  const { t } = useTranslation()
  const { oneDay, dayTokens, tokens } = overview
  const basis = averageBasis(overview, t)
  const source = (
    <Tooltip label={t('claudeCode.stats.tokens.source')}>
      <span className={styles.info} tabIndex={0} aria-label={t('claudeCode.stats.tokens.source')}>
        <Info size={INFO_ICON_SIZE} aria-hidden />
      </span>
    </Tooltip>
  )

  if (oneDay) {
    const title = t('claudeCode.stats.tokens.today')

    return (
      <Card
        size="sm"
        title={title}
        description={dayTokensNote(overview, reading, t)}
        actions={source}>
        <StatsHourBars
          values={dayTokens.hours}
          top={scaleTop([dayTokens.top], MILLION)}
          peaks={dayTokens.peaks.slice(0, 1)}
          scale={tokenScale}
          tip={(hour, spent) => tokenHourTip(hour, spent, dayTokens.peaks, t)}
          label={title}
          series="tokens"
        />
      </Card>
    )
  }

  const title = t('claudeCode.stats.tokens.aDay')
  const average = tokens.average && (
    <span className={styles.aside}>
      {t('claudeCode.stats.tokens.average', { value: tokenMillions(tokens.average.tokens) })}
    </span>
  )

  return (
    <Card
      size="sm"
      title={title}
      description={tokensNote(overview, reading, t)}
      actions={
        <>
          {average && basis ? <Tooltip label={basis}>{average}</Tooltip> : average}
          {source}
        </>
      }>
      <StatsLineChart
        dates={tokens.dates}
        values={tokens.tokens}
        label={title}
        floor={MILLION}
        tick={tokenScale}
        tip={(spent) => t('claudeCode.stats.tokens.dayTip', { value: tokenMillions(spent) })}
        series="tokens"
      />
    </Card>
  )
}
