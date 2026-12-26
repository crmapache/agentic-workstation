import { useTranslation } from 'react-i18next'

import { TRACKER_TEMPLATES } from '@shared/tracker'

import styles from './NewList.module.scss'
import type { NewListProps } from './NewList.types'
import { TemplateTile } from './parts/TemplateTile'

/**
 * Новый лист на месте доски (ADR 0289, вариант B прототипа): шаблоны плитками со схемой, одно
 * нажатие - и лист готов, а имя дописывают прямо во вкладке. Это же видно в проекте, где листов ещё
 * нет.
 */
export const NewList = ({ onPick }: NewListProps) => {
  const { t } = useTranslation()

  return (
    <div className={styles.newList}>
      <h2 className={styles.heading}>{t('tracker.newList.title')}</h2>
      <div className={styles.tiles}>
        {TRACKER_TEMPLATES.map((template) => (
          <TemplateTile key={template} template={template} onPick={() => onPick(template)} />
        ))}
      </div>
    </div>
  )
}
