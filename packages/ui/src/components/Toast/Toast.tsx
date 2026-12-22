import { useId } from 'react'
import clsx from 'clsx'

import { Avatar } from '../Avatar/Avatar'
import { letterCase } from '../Badge/Badge.utils'
import { useFold } from '../Fold/Fold.hooks'
import { clampedHeight } from '../Fold/Fold.utils'
import { ProgressBar } from '../ProgressBar/ProgressBar'
import { ALARM_ALIGN_IGNORE } from './Toast.constants'
import { useCountdown } from './Toast.hooks'
import styles from './Toast.module.scss'
import type { ToastProps } from './Toast.types'
import { ToastTools } from './parts/ToastTools'

/**
 * Карточка уведомления: заголовок (над ним, по желанию, чьё и от кого) с крестиком, пояснение,
 * полоса прогресса, действия. Чьё (проект) - значком на месте точки тона и именем в начале
 * строки над заголовком. С autoCloseMs уходит сама, пока её не держат мышью или
 * открытым меню её значка (кольцо вокруг крестика показывает, сколько осталось). С more длинное пояснение свёрнуто до нескольких строк,
 * стрелка у крестика раскрывает его здесь же. Сама себя не позиционирует - её кладут в зону
 * уведомлений окна, которая и решает, где и в каком порядке они стоят.
 */
export const Toast = ({
  title,
  eyebrow,
  owner,
  description,
  more,
  tone = 'neutral',
  progress,
  actions,
  tools,
  expand,
  close,
}: ToastProps) => {
  const textId = useId()
  const { textRef, isExpanded, canFold, toggle } = useFold(
    description,
    more !== undefined,
    clampedHeight,
  )
  // Раскрыл длинное - значит, читает: раскрытая карточка сама не уходит, а свёрнутая снова
  // отсчитывает с начала.
  const autoCloseMs = isExpanded ? undefined : close?.autoCloseMs
  const { rootRef, arcRef, holdProps } = useCountdown(autoCloseMs, () => close?.onClose())
  // Строка над заголовком: имя владельца ярче, «от кого» - за ним через точку.
  const above = [owner?.name, eyebrow].filter(Boolean).join(' · ')
  const lead = owner ? (
    <>
      <span className={styles.owner}>{owner.name}</span>
      {eyebrow && ` · ${eyebrow}`}
    </>
  ) : (
    eyebrow || title
  )

  return (
    <div
      ref={rootRef}
      role="status"
      className={clsx(
        styles.toast,
        styles[tone],
        isExpanded && styles.expanded,
        owner && styles.owned,
      )}
      {...holdProps}>
      {/* Первая строка - та, у которой точка тона (или значок владельца) и кнопки: чьё и от кого,
          а без них - заголовок. */}
      <div className={clsx(styles.header, above ? styles.eyebrow : styles.title)}>
        {owner && (
          <span className={styles.mark}>
            <Avatar {...owner.avatar} size="xs" />
            {tone === 'danger' && (
              <span className={styles.alarm} data-align-ignore={ALARM_ALIGN_IGNORE} />
            )}
          </span>
        )}
        <div className={styles.lead} data-case={letterCase(above || title)}>
          {lead}
        </div>
        <ToastTools
          fold={more && canFold ? { more, isExpanded, textId, onToggle: toggle } : undefined}
          tools={tools}
          expand={expand}
          close={close && { ...close, autoCloseMs }}
          arcRef={arcRef}
        />
      </div>
      {above && <div className={styles.title}>{title}</div>}
      {description && (
        <div
          ref={textRef}
          id={textId}
          className={clsx(
            styles.description,
            more && (isExpanded ? styles.unfolded : styles.folded),
          )}>
          {description}
        </div>
      )}
      {progress !== undefined && (
        <div className={styles.progress}>
          <ProgressBar value={progress} label={title} />
        </div>
      )}
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  )
}
