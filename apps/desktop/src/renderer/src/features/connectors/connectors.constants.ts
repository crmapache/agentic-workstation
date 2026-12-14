import type { ToolAccess } from '@shared/connectors'

import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

/**
 * Тон ступени доступа инструмента: чтение спокойное, запись заметная, отправка - внимание. Общий
 * у вида коннекторов и окна задания ИИ.
 */
export const ACCESS_TONES: Record<ToolAccess, BadgeTone> = {
  read: 'neutral',
  write: 'info',
  outbound: 'warning',
}
