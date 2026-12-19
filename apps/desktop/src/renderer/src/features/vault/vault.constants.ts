import { Braces, KeyRound, StickyNote } from 'lucide-react'

import type { SecretKind, SecretAccess } from '@shared/secrets'

import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

import type { IconLook } from './vault.types'

/** Значок записи по виду - когда ни человек, ни имя с сайтом другого не подсказали. */
export const KIND_LOOKS: Record<SecretKind, IconLook> = {
  login: { icon: KeyRound, tone: 'accent' },
  note: { icon: StickyNote, tone: 'warning' },
  env: { icon: Braces, tone: 'info' },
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
