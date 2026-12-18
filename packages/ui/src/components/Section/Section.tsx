import { useId } from 'react'
import clsx from 'clsx'
import { ChevronRight } from 'lucide-react'

import { SECTION_FOLD_CHEVRON_SIZE, SECTION_FOLD_CHEVRON_STROKE_WIDTH } from './Section.constants'
import styles from './Section.module.scss'
import type { SectionProps } from './Section.types'
import { SectionTitle } from './parts/SectionTitle'

/**
 * Раздел с шапкой: заголовок, число, строка состояния, справа действия и «?» с пояснением
 * у самого края, под ним - содержимое. lg - разделы вида под PageHeader (заголовок h2 и линия),
 * md - группа внутри раздела вида строкой со значком, sm - разделы внутри Modal и карточки
 * (подпись капсом, h3). С collapse сворачивается до шапки стрелкой перед заголовком, как поток
 * трекера и строка дерева (ADR 0235). Рамки нет: содержимое само в плитках и строках, в
 * отличие от Card.
 */
export const Section = ({
  title,
  count,
  description,
  icon,
  iconTone,
  collapse,
  help,
  actions,
  size = 'lg',
  children,
}: SectionProps) => {
  const titleId = useId()
  const Heading = size === 'lg' ? 'h2' : 'h3'
  const expanded = collapse?.expanded ?? true

  return (
    <section
      className={clsx(
        styles.section,
        styles[size],
        collapse && styles.collapsible,
        collapse && expanded && styles.expanded,
      )}
      aria-labelledby={titleId}>
      <div className={styles.head}>
        <div className={styles.text}>
          <Heading id={titleId} className={styles.title}>
            {collapse ? (
              <button
                type="button"
                className={styles.toggle}
                aria-expanded={expanded}
                onClick={collapse.onToggle}>
                <ChevronRight
                  className={styles.chevron}
                  size={SECTION_FOLD_CHEVRON_SIZE}
                  strokeWidth={SECTION_FOLD_CHEVRON_STROKE_WIDTH}
                  aria-hidden
                />
                <SectionTitle title={title} count={count} icon={icon} iconTone={iconTone} />
              </button>
            ) : (
              <SectionTitle title={title} count={count} icon={icon} iconTone={iconTone} />
            )}
          </Heading>
          {description && <p className={styles.description}>{description}</p>}
        </div>
        {(actions || help) && (
          <div className={styles.actions}>
            {actions}
            {help}
          </div>
        )}
      </div>
      {expanded && children}
    </section>
  )
}
