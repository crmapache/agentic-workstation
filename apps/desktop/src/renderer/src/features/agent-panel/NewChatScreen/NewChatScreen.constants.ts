import { Cpu, Zap, Brain, ShieldCheck } from 'lucide-react'

import type { NewChatRow } from './NewChatScreen.types'

/**
 * Строки - то, с чем рождается вкладка: модель, усилие, режим и быстрый режим (последний - только
 * у провайдера, который его умеет, ADR 0248).
 */
export const NEW_CHAT_ROWS: readonly NewChatRow[] = [
  { field: 'model', screen: 'newChatModel', icon: Cpu },
  { field: 'effort', screen: 'newChatEffort', icon: Brain },
  { field: 'mode', screen: 'newChatMode', icon: ShieldCheck },
  { field: 'fast', screen: 'newChatFast', icon: Zap },
]

/** Значения быстрого режима в списке: просить включить или выключить; null - не просить. */
export const FAST_ON = 'on'
export const FAST_OFF = 'off'
