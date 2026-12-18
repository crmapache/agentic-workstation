import styles from '../Section.module.scss'
import type { SectionTitleProps } from '../Section.types'
import { letterCase } from '../../Badge/Badge.utils'
import { IconPlaque } from '../../IconPlaque/IconPlaque'

/**
 * Строка заголовка раздела: значок вида, подпись и число. Подпись и число - серединами заглавных
 * на одной линии, значок - по середине ряда.
 */
export const SectionTitle = ({ title, count, icon, iconTone }: SectionTitleProps) => (
  <>
    {icon && <IconPlaque icon={icon} tone={iconTone} bare />}
    <span className={styles.line}>
      <span className={styles.label} data-case={letterCase(title)}>
        {title}
      </span>
      {count !== undefined && <span className={styles.count}>{count}</span>}
    </span>
  </>
)
