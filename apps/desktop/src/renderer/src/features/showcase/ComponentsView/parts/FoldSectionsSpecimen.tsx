import { useState } from 'react'
import { Bot, Sparkles, ScrollText } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Section } from '@agentic-workstation/ui/Section'
import { Tile } from '@agentic-workstation/ui/Tile'

import styles from '../ComponentsView.module.scss'
import { Specimen } from '../../Specimen/Specimen'

/**
 * Образец свёртки (ADR 0235): раздел lg и группы md строками со значком вида без плашки, как в
 * харнессе. Раскрытая группа - плитки с настоящим именем над заголовком и нижней строкой у низа.
 */
export const FoldSectionsSpecimen = () => {
  const { t } = useTranslation('showcase')
  const [open, setOpen] = useState<Record<string, boolean>>({ level: true, skills: true })

  const collapseOf = (key: string) => ({
    expanded: open[key] === true,
    onToggle: () => setOpen((state) => ({ ...state, [key]: !state[key] })),
  })

  return (
    <Specimen label={t('specimens.foldSections')} wide layout="column">
      <div className={styles.pageBox}>
        <div className={styles.pageBody}>
          <Section
            title={t('samples.foldLevel')}
            count={t('samples.foldLevelCount')}
            collapse={collapseOf('level')}>
            <div className={styles.foldRows}>
              <Section
                size="md"
                icon={ScrollText}
                iconTone="info"
                title={t('samples.foldRules')}
                count={10}
                collapse={collapseOf('rules')}>
                <p className={styles.sampleText}>{t('samples.sectionCompactBody')}</p>
              </Section>
              <Section
                size="md"
                icon={Sparkles}
                iconTone="accent"
                title={t('samples.foldSkills')}
                count={2}
                collapse={collapseOf('skills')}>
                <div className={styles.tileGrid}>
                  <Tile
                    icon={Sparkles}
                    iconTone="accent"
                    name={t('samples.tileName')}
                    title={t('samples.tileWrapTitle')}
                    description={t('samples.tileWrapDescription')}
                    wrapTitle
                    wrapDescription
                    meta={t('samples.tileWrapMeta')}
                    onClick={() => undefined}
                  />
                  <Tile
                    icon={Sparkles}
                    iconTone="accent"
                    name={t('samples.tileNameSecond')}
                    title={t('samples.tileSecondTitle')}
                    description={t('samples.tileSecondDescription')}
                    wrapTitle
                    wrapDescription
                    meta={t('samples.tileSecondMeta')}
                    onClick={() => undefined}
                  />
                </div>
              </Section>
              <Section
                size="md"
                icon={Bot}
                iconTone="success"
                title={t('samples.foldAgents')}
                count={31}
                collapse={collapseOf('agents')}>
                <p className={styles.sampleText}>{t('samples.sectionCompactBody')}</p>
              </Section>
            </div>
          </Section>
        </div>
      </div>
    </Specimen>
  )
}
