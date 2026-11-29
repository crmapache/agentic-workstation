import { IconButton } from '@agentic-workstation/ui/IconButton'

import styles from '../WalkthroughPanel.module.scss'
import type { ToolButtonProps } from '../WalkthroughPanel.types'

/**
 * Кнопка пульта: значок и подпись под ним. Подпись видна всегда, поэтому подсказки нет: в окне
 * шириной с пульт она всплывала бы поверх подписи соседней кнопки. Имя для скринридера - у кнопки.
 */
export const ToolButton = ({
  icon,
  label,
  active = false,
  disabled = false,
  danger = false,
  onPress,
}: ToolButtonProps) => (
  <div className={styles.tool}>
    <IconButton
      icon={icon}
      label={label}
      variant={danger ? 'danger' : active ? 'primary' : 'ghost'}
      active={active}
      tooltip={false}
      aria-disabled={disabled}
      onClick={onPress}
    />
    <span className={disabled ? styles.captionOff : styles.caption} aria-hidden>
      {label}
    </span>
  </div>
)
