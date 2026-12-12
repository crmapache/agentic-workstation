import { useTranslation } from 'react-i18next'

import { Section } from '@agentic-workstation/ui/Section'

import styles from '../HarnessView.module.scss'
import type { HarnessSectionsProps } from '../HarnessView.types'
import { tokensLabel } from '../../harness.utils'
import { HarnessTile } from './HarnessTile'

/**
 * Разделы вида: уровни от общего к частному (или виды), в каждом - группы плиток. У раздела -
 * сколько в нём и сколько он кладёт в контекст с первого сообщения.
 */
export const HarnessSections = ({ sections }: HarnessSectionsProps) => {
  const { t } = useTranslation()

  return sections.map((section) => (
    <Section
      key={section.key}
      title={section.title}
      count={
        section.tokens > 0
          ? t('harness.section.countTokens', {
              count: section.count,
              tokens: tokensLabel(section.tokens),
            })
          : section.count
      }>
      <div className={styles.groups}>
        {section.groups.map((group) => (
          <Section key={group.key} size="sm" title={group.title} count={group.items.length}>
            <div className={styles.grid}>
              {group.items.map((item) => (
                <HarnessTile key={item.id} item={item} />
              ))}
            </div>
          </Section>
        ))}
      </div>
    </Section>
  ))
}
