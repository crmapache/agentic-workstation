import type { PermissionMode } from '@shared/conversation'

/**
 * Режимы по свободе: только чтение и план ничего не пишут, default спрашивает на каждом шаге,
 * дальше - правки сами, классификатор, всё без вопросов. Заданию и сценарию агент ставит режим не
 * свободнее режима новых вкладок человека (ADR 0121, 0214) - шкала у них одна.
 */
export const MODE_FREEDOM: Record<PermissionMode, number> = {
  readOnly: 0,
  plan: 0,
  default: 1,
  acceptEdits: 2,
  auto: 3,
  bypassPermissions: 4,
}

export const isPermissionMode = (value: string): value is PermissionMode =>
  Object.hasOwn(MODE_FREEDOM, value)

/** Режим не свободнее потолка. */
export const isWithin = (mode: PermissionMode, ceiling: PermissionMode): boolean =>
  MODE_FREEDOM[mode] <= MODE_FREEDOM[ceiling]
