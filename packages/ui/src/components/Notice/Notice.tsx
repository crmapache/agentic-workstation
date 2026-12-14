import clsx from 'clsx'
import { X } from 'lucide-react'

import { letterCase } from '../Badge/Badge.utils'
import { ICON_SCALE, ICON_STROKE } from '../Icon/Icon.constants'
import { IconButton } from '../IconButton/IconButton'
import styles from './Notice.module.scss'
import type { NoticeProps } from './Notice.types'

/**
 * Плашка-сообщение (ADR 0212): тон в подложке, рамке и тексте, подпись - первое слово строки,
 * значок, действия и крестик - у первой строки. Одна на окно и телефон вместо своей в каждой фиче;
 * кнопки внутри - в тоне плашки (tinted), серое на цветном читалось пятном. Не служебная строка
 * журнала (NoteLine): та без подложки и стоит в ленте.
 */
export const Notice = ({
  tone = 'neutral',
  icon: Icon,
  label,
  children,
  detail,
  actions,
  actionsBelow = false,
  onClose,
  closeLabel,
  role = 'status',
}: NoticeProps) => (
  <div role={role === 'none' ? undefined : role} className={clsx(styles.notice, styles[tone])}>
    {Icon && (
      <Icon className={styles.icon} size={ICON_SCALE.sm} strokeWidth={ICON_STROKE} aria-hidden />
    )}
    <div className={clsx(styles.main, actionsBelow && styles.below)}>
      <div className={styles.content}>
        {/* Текст из одних строчных встаёт по середине строчных, остальное - заглавных (ADR 0184). */}
        <div
          className={styles.text}
          data-case={!label && typeof children === 'string' ? letterCase(children) : undefined}>
          {label && <span className={styles.word}>{label}</span>}
          {label && ' '}
          {children}
        </div>
        {detail && <div className={styles.detail}>{detail}</div>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
    {onClose && (
      <span className={styles.close}>
        <IconButton icon={X} label={closeLabel} size="sm" variant="tinted" onClick={onClose} />
      </span>
    )}
  </div>
)
