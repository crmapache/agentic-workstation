import { Braces, KeyRound, StickyNote } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import type { SecretKind, SecretAccess } from '@shared/secrets'

import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

/** Иконка записи по виду - одна у плитки и в шапке окна записи. */
export const KIND_ICONS: Record<SecretKind, LucideIcon> = {
  login: KeyRound,
  note: StickyNote,
  env: Braces,
}

/** Тон плашки иконки: вид записи узнаётся цветом, как тип коннектора. */
export const KIND_TONES: Record<SecretKind, BadgeTone> = {
  login: 'accent',
  note: 'warning',
  env: 'info',
}

/**
 * Тон метки доступа ИИ: «спросит» ждёт человека - внимание, «выключено» - спокойно, «без
 * вопроса» - в порядке (на плитке её не ставят: это обычное состояние записи).
 */
export const ACCESS_TONES: Record<SecretAccess, BadgeTone> = {
  allow: 'success',
  ask: 'warning',
  deny: 'neutral',
}
