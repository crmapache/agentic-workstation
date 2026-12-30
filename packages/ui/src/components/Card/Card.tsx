import type { MouseEvent } from 'react'
import clsx from 'clsx'
import { ChevronUp, ChevronDown } from 'lucide-react'

import { Avatar } from '../Avatar/Avatar'
import { IconButton } from '../IconButton/IconButton'
import { CARD_ICON_SIZE, CARD_ICON_STROKE_WIDTH } from './Card.constants'
import styles from './Card.module.scss'
import type { CardProps } from './Card.types'
import { isAreaPress } from './Card.utils'

/**
 * Стеклянная карточка внутри панели: заголовок, строка состояния, справа число, действия и «?»
 * справки у самого края, содержимое. owner - чья карточка: значок проекта на месте иконки, имя
 * первым в строке под заголовком. Для группы настроек, сводки, блока в GUI провайдера. Тон accent - то, что
 * ждёт ответа человека: оранжевая рамка и заголовок. fit - не выше места, где стоит: тело
 * сжимается, шапка на виду. onPress - карточка нажимается вся (ведёт к своему предмету), её
 * кнопки - сами по себе. collapse - сворачивается до шапки стрелкой и щелчком по шапке.
 * menu - «⋯» правее стрелки. hint - слово
 * в строке заголовка, footer - подвал за линией (плитки ленты и дока панели провайдера). Всплывающее
 * поверх окна - Popover или Dialog, не карточка.
 */
export const Card = ({
  title,
  count,
  description,
  hint,
  icon: Icon,
  owner,
  help,
  tone = 'neutral',
  size = 'md',
  actions,
  footer,
  role,
  fit = false,
  onPress,
  collapse,
  menu,
  children,
}: CardProps) => {
  const hasHeader = Boolean(title || actions || help || collapse || menu || count !== undefined)
  // Содержимое, которое вызывающий спрятал сам (вопрос, свёрнутый своей стрелкой), - без тела.
  const hasBody = children !== undefined && children !== null && children !== false
  const isCollapsed = collapse?.expanded === false

  const titleLine = title && (
    <div className={styles.title}>
      {owner ? (
        <span className={styles.mark}>
          <Avatar {...owner.avatar} size="xs" />
        </span>
      ) : (
        Icon && (
          <Icon
            className={styles.icon}
            size={CARD_ICON_SIZE}
            strokeWidth={CARD_ICON_STROKE_WIDTH}
            aria-hidden
          />
        )
      )}
      <span className={styles.titleText}>{title}</span>
    </div>
  )

  const handleClick = (event: MouseEvent<HTMLElement>) => {
    if (onPress && isAreaPress(event)) onPress()
  }

  // Шапку, которая свернула или раскрыла карточку, площадь карточки с onPress уже не видит.
  const handleHeaderClick = (event: MouseEvent<HTMLElement>) => {
    if (!collapse || !isAreaPress(event)) return

    event.preventDefault()
    collapse.onToggle()
  }

  return (
    <section
      role={role}
      aria-label={title}
      className={clsx(
        styles.card,
        styles[tone],
        styles[size],
        fit && styles.fit,
        onPress && styles.pressable,
        collapse && styles.collapsible,
        isCollapsed && styles.collapsed,
        !isCollapsed && !hasBody && footer === undefined && styles.headerOnly,
      )}
      onClick={onPress && handleClick}>
      {hasHeader && (
        <>
          <div
            className={clsx(styles.header, !owner && !description && styles.oneLine)}
            onClick={collapse && handleHeaderClick}>
            <div className={clsx(styles.heading, hint !== undefined && styles.grow)}>
              {hint !== undefined && titleLine ? (
                <div className={styles.titleLine}>
                  {titleLine}
                  <div className={styles.hint}>{hint}</div>
                </div>
              ) : (
                titleLine
              )}
              {owner ? (
                <div className={styles.description}>
                  <span className={styles.owner}>{owner.name}</span>
                  {description && ` · ${description}`}
                </div>
              ) : (
                description && <div className={styles.description}>{description}</div>
              )}
            </div>
            {(actions || help || collapse || menu || count !== undefined) && (
              <div className={styles.actions}>
                {count !== undefined && <span className={styles.count}>{count}</span>}
                {actions}
                {collapse && (
                  <IconButton
                    icon={collapse.expanded ? ChevronUp : ChevronDown}
                    size="sm"
                    label={collapse.label}
                    aria-expanded={collapse.expanded}
                    onClick={collapse.onToggle}
                  />
                )}
                {menu}
                {help}
              </div>
            )}
          </div>
          {size === 'md' && !isCollapsed && hasBody && <div className={styles.divider} />}
        </>
      )}
      {!isCollapsed && hasBody && <div className={styles.body}>{children}</div>}
      {!isCollapsed && footer !== undefined && <div className={styles.footer}>{footer}</div>}
    </section>
  )
}
