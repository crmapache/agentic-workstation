import type { ProviderId } from '@shared/providers'

import type { PopoverProps } from '@agentic-workstation/ui/Popover.types'

import type { ChatTarget } from '../../../state/chat-targets.hooks'

export type ChatMenuProps = {
  /** Связка с кнопкой, которая меню открывает, - из usePopover. */
  popoverProps: Pick<PopoverProps, 'id' | 'ref' | 'onToggle'>
  isOpen: boolean
  label: string
  targets: readonly ChatTarget[]
  /** Проект открыт: без него чату негде начаться, и пункты говорят это сами. */
  canStart: boolean
  onPick: (provider: ProviderId) => void
}
