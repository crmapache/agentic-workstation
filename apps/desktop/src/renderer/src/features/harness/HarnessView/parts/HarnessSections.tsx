import { useTranslation } from 'react-i18next'

import { Section } from '@agentic-workstation/ui/Section'

import { useHarnessFold } from '../HarnessView.hooks'
import styles from '../HarnessView.module.scss'
import type { HarnessSectionsProps } from '../HarnessView.types'
import { KIND_ICONS, KIND_TONES } from '../../harness.constants'
import { tokensLabel } from '../../harness.utils'
import { HarnessTile } from './HarnessTile'

/**
 * Разделы вида: уровни от общего к частному (или виды), в каждом - группы строками со значком
 * вида и числом. Уровень и группа сворачиваются (ADR 0235): свёрнутые стоят плотным списком, и
 * до следующего уровня не надо листать сотню плиток. У раздела - сколько в нём и сколько он
 * кладёт в контекст с первого сообщения.
 */
export const HarnessSections = ({ sections }: HarnessSectionsProps) => {
  const { t } = useTranslation()
  const collapseOf = useHarnessFold()

  return (
    <div className={styles.levels}>
      {sections.map((section) => (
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
          }
          collapse={collapseOf(section.key)}>
          <div className={styles.groups}>
            {section.groups.map((group) => (
              <Section
                key={group.key}
                size="md"
                icon={group.kind ? KIND_ICONS[group.kind] : undefined}
                iconTone={group.kind ? KIND_TONES[group.kind] : undefined}
                title={group.title}
                count={group.items.length}
                collapse={collapseOf(group.key)}>
                <div className={styles.grid}>
                  {group.items.map((item) => (
                    <HarnessTile key={item.id} item={item} />
                  ))}
                </div>
              </Section>
            ))}
          </div>
        </Section>
      ))}
    </div>
  )
}
