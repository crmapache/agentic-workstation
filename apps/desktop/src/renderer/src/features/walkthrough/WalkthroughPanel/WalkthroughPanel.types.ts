import type { LucideIcon } from 'lucide-react'

import type { VoiceCallState } from '@shared/voice'
import type { WalkthroughPen, WalkthroughTools, WalkthroughPanelCall } from '@shared/walkthrough'

/** Кнопка пульта - значок; у инструмента - взят ли он сейчас. */
export type ToolButtonProps = {
  icon: LucideIcon
  label: string
  active?: boolean
  disabled?: boolean
  /** Необратимое (положить трубку) - красным. */
  danger?: boolean
  onPress: () => void
}

/** Инструмент панели: нажатие берёт его, а взятый - откладывает. */
export type PenButtonProps = Omit<ToolButtonProps, 'onPress'> & {
  pen: WalkthroughPen
  onPick: (pen: WalkthroughPen) => void
}

/** Что делает звонок - значком тоном состояния. */
export type CallStateProps = { state: VoiceCallState }

/** Звонок на пульте: состояние и трубка. */
export type CallControlsProps = {
  call: WalkthroughPanelCall
  onHangUp: () => void
}

/** Инструменты человека в звонке с экраном: маркер и «стереть». */
export type ShowToolsProps = {
  tools: WalkthroughTools
  onPick: (pen: WalkthroughPen) => void
  onErase: () => void
}
