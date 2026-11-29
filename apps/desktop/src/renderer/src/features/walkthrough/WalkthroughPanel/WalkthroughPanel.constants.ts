import type { LucideIcon } from 'lucide-react'
import {
  Ear,
  Mic,
  Brain,
  Pause,
  Eraser,
  MicOff,
  Wrench,
  WifiOff,
  PhoneOff,
  PhoneCall,
  AudioLines,
  Highlighter,
} from 'lucide-react'

import type { VoiceCallState } from '@shared/voice'

import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

/** Инструменты панели по порядку: значок и ключ подписи (ADR 0138 - один маркер). */
export const PEN_TOOLS = [
  { pen: 'marker', icon: Highlighter, labelKey: 'walkthrough.panel.marker' },
] as const

/** Кнопка «стереть мои пометки» под инструментами. */
export const ERASE_ICON = Eraser

/** Микрофон звонка на пульте: включён и выключен. */
export const MIC_ICON = Mic
export const MIC_OFF_ICON = MicOff

/** Положить трубку - и знак кончившегося звонка. */
export const HANG_UP_ICON = PhoneOff

/**
 * Что делает звонок - значком и тоном (ADR 0140): слушает и говорит - цветом, думает и работает -
 * тихо, переподключается - предупреждением.
 */
export const CALL_STATE_SIGNS: Record<VoiceCallState, { icon: LucideIcon; tone: BadgeTone }> = {
  connecting: { icon: PhoneCall, tone: 'neutral' },
  listening: { icon: Ear, tone: 'success' },
  speaking: { icon: AudioLines, tone: 'accent' },
  thinking: { icon: Brain, tone: 'neutral' },
  working: { icon: Wrench, tone: 'neutral' },
  reconnecting: { icon: WifiOff, tone: 'warning' },
  paused: { icon: Pause, tone: 'neutral' },
}
