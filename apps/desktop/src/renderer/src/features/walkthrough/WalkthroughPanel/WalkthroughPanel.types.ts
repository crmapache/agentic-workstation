import type { LucideIcon } from 'lucide-react'

import type { VoiceCallState } from '@shared/voice'
import type { WalkthroughPen, WalkthroughTools, WalkthroughPanelCall } from '@shared/walkthrough'

/** Кнопка пульта: значок над подписью; у инструмента - взят ли он сейчас. */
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

/** Что делает звонок - значком над подписью. */
export type CallStateProps = { state: VoiceCallState }

/** Звонок на пульте: состояние, микрофон и трубка. */
export type CallControlsProps = {
  call: WalkthroughPanelCall
  onMute: (on: boolean) => void
  onHangUp: () => void
}

/** Инструменты человека в показе: маркер и «стереть». */
export type ShowToolsProps = {
  tools: WalkthroughTools
  onPick: (pen: WalkthroughPen) => void
  onErase: () => void
}
