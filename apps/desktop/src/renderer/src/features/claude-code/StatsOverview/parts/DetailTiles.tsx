import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { Card } from '@amazing-ide/ui/Card'

import { TOOL_TONES } from '../StatsOverview.constants'
import styles from '../StatsOverview.module.scss'
import type { OverviewPartProps } from '../StatsOverview.types'
import { duration, groupThousands } from '../../stats-format.utils'
import { FactsTile } from './FactsTile'
import { ShareBar } from './ShareBar'

/**
 * Нижний ряд плиток: что делал агент (инструменты), куда ушли часы (проекты - единственное
 * место, где день делится по проектам), файлы и разговоры с моделями.
 */
export const DetailTiles = ({ overview }: OverviewPartProps) => {
  const { t } = useTranslation()
  const { tools, projects, files, oneDay } = overview
  const scope = oneDay ? ('Today' as const) : ('Range' as const)
  const total = files.added + files.removed

  return (
    <div className={styles.tiles}>
      <Card size="sm" title={t('claudeCode.stats.tools.title')}>
        <div className={styles.rows}>
          {tools.length === 0 && (
            <span className={styles.foot}>{t(`claudeCode.stats.tools.none${scope}`)}</span>
          )}
          {tools.map((tool) => (
            <span key={tool.name} className={styles.row}>
              <span className={styles.rowName}>{tool.name}</span>
              <ShareBar share={tool.share} className={styles[TOOL_TONES[tool.name] ?? 'neutral']} />
              <span className={styles.rowValue}>{groupThousands(tool.count)}</span>
            </span>
          ))}
        </div>
      </Card>
      <Card size="sm" title={t('claudeCode.stats.projects.title')}>
        <div className={styles.rows}>
          {projects.length === 0 && (
            <span className={styles.foot}>{t(`claudeCode.stats.projects.none${scope}`)}</span>
          )}
          {projects.map((project) => (
            <span key={project.key} className={styles.stack}>
              <span className={styles.stackTop}>
                <span className={clsx(styles.stackName, project.current && styles.stackCurrent)}>
                  {project.name || t('claudeCode.stats.projects.unnamed')}
                </span>
                <span className={styles.rowValue}>{duration(project.minutes)}</span>
              </span>
              <ShareBar share={project.share} />
            </span>
          ))}
        </div>
      </Card>
      <Card size="sm" title={t('claudeCode.stats.files.title')}>
        <div className={styles.body}>
          <span className={styles.pair}>
            <span className={styles.added}>
              {t('claudeCode.stats.files.added', { value: groupThousands(files.added) })}
            </span>
            <span className={styles.removed}>
              {t('claudeCode.stats.files.removed', { value: groupThousands(files.removed) })}
            </span>
          </span>
          <span className={styles.split}>
            <ShareBar
              share={total === 0 ? 0.5 : files.added / total}
              bare
              className={styles.splitAdded}
            />
            <ShareBar
              share={total === 0 ? 0.5 : files.removed / total}
              bare
              className={styles.splitRemoved}
            />
          </span>
          <span className={styles.foot}>
            {t('claudeCode.stats.files.foot', {
              touched: groupThousands(files.touched),
              refused: t('claudeCode.stats.files.refused', { count: files.refused }),
              biggest: groupThousands(files.biggest),
            })}
          </span>
        </div>
      </Card>
      <FactsTile overview={overview} />
    </div>
  )
}
