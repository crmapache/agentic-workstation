import { useTranslation } from 'react-i18next'

import styles from '../ScenarioShelves.module.scss'
import type { ShelfFactsProps } from '../ScenarioShelves.types'

/**
 * Вторая строка сценария: сколько этапов и карточек, цикл, «по пункту», о чём спросит перед
 * стартом. Сломанный вместо этого говорит, что его надо чинить и сколько бед: запуск всё равно
 * откажет, а что не так, скажет редактор.
 */
export const ShelfFacts = ({ facts }: ShelfFactsProps) => {
  const { t } = useTranslation()

  if (facts.broken)
    return (
      <span className={styles.facts}>
        <span className={styles.broken}>{t('claudeCode.scenarios.shelves.broken')}</span>
        <span className={styles.broken}>
          {t('claudeCode.scenarios.shelves.problems', { count: facts.problems })}
        </span>
      </span>
    )

  return (
    <span className={styles.facts}>
      <span className={styles.fact}>
        {t('claudeCode.scenarios.shelves.stages', { count: facts.stages })}
      </span>
      <span className={styles.fact}>
        {t('claudeCode.scenarios.shelves.cards', { count: facts.cards })}
      </span>
      {facts.hasLoop && (
        <span className={styles.chip}>{t('claudeCode.scenarios.shelves.hasLoop')}</span>
      )}
      {facts.perItem && (
        <span className={styles.chip}>{t('claudeCode.scenarios.shelves.perItem')}</span>
      )}
      {facts.asks.length > 0 && (
        <span className={styles.chip}>
          {t('claudeCode.scenarios.shelves.asksFor', { names: facts.asks.join(', ') })}
        </span>
      )}
    </span>
  )
}
