import { IconButton } from '@agentic-workstation/ui/IconButton'

import type { ToolButtonProps } from '../WalkthroughPanel.types'

/**
 * Кнопка пульта - значок, как у капсулы внизу. Подсказки нет: в окне шириной с пульт она не
 * всплывёт; знаки общепринятые, имя - для скринридера.
 */
export const ToolButton = ({
  icon,
  label,
  active = false,
  disabled = false,
  danger = false,
  onPress,
}: ToolButtonProps) => (
  <IconButton
    icon={icon}
    label={label}
    variant={danger ? 'danger' : active ? 'primary' : 'ghost'}
    active={active}
    tooltip={false}
    aria-disabled={disabled}
    onClick={onPress}
  />
)
