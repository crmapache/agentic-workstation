import type { ToolAction } from '@shared/conversation-feed'
import { spokenText } from '@shared/message-markup'

import type { FeedItemWire, ToolActionWire } from '@agentic-workstation/remote-protocol/wire-types'

/**
 * Вид действия вызова - телефону (ADR 0083): по нему он рисует строку вызова и вопрос
 * разрешения у любого провайдера, а не по именам инструментов Claude Code. Без диффа по входу
 * (preview): правка и так едет своим результатом, а второй её дифф удвоил бы правку в кадре и
 * раньше времени гнал бы её в карточку.
 */
export const actionWire = (action: ToolAction): ToolActionWire => {
  switch (action.kind) {
    case 'edit':
      return { kind: 'edit', path: action.path }
    case 'write':
      return { kind: 'write', path: action.path, lines: action.lines }
    // Артефакта протокол телефона не знает: строкой «другое» с описанием и путём.
    case 'artifact':
      return { kind: 'other', target: action.summary, path: action.path }
    default:
      return action
  }
}

/**
 * Элемент ленты для телефона. У вызова инструмента - вид действия (поле - ToolAction ленты IDE).
 * Сообщение человека - словами, как он видел его в поле (spokenText, ADR 0234): чипов телефон не
 * рисует, и карточка трекера шла бы тегом со ссылкой и описанием на весь экран.
 */
export const itemForPhone = (item: FeedItemWire): FeedItemWire => {
  if (item.kind === 'user' && typeof item['text'] === 'string') {
    return { ...item, text: spokenText(item['text']) }
  }

  return item.kind === 'tool' && typeof item['action'] === 'object' && item['action'] !== null
    ? { ...item, action: actionWire(item['action'] as ToolAction) }
    : item
}
