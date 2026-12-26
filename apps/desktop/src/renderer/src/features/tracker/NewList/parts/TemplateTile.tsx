import { useTranslation } from 'react-i18next'

import styles from '../NewList.module.scss'
import type { TemplateTileProps } from '../NewList.types'
import { TEMPLATE_ICONS } from '../../tracker.constants'
import { TemplatePreview } from './TemplatePreview'

/** Шаблон плиткой: схема, название со значком вкладки и что это. */
export const TemplateTile = ({ template, onPick }: TemplateTileProps) => {
  const { t } = useTranslation()
  const Icon = TEMPLATE_ICONS[template]

  return (
    <button type="button" className={styles.tile} onClick={onPick}>
      <TemplatePreview template={template} />
      <span className={styles.name}>
        <Icon className={styles.icon} aria-hidden />
        <span className={styles.label}>{t(`tracker.newList.${template}.title`)}</span>
      </span>
      <span className={styles.note}>{t(`tracker.newList.${template}.note`)}</span>
    </button>
  )
}
