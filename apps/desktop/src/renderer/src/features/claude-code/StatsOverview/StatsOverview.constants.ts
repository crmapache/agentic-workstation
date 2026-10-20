import type { ToolTone } from './StatsOverview.types'

/** Значок «откуда цифра» в шапке карточки токенов. */
export const INFO_ICON_SIZE = 13

/** Тон полосы инструмента - как его чип в ленте; неизвестный - нейтральный. */
export const TOOL_TONES: Record<string, ToolTone> = {
  Read: 'neutral',
  Grep: 'neutral',
  Glob: 'neutral',
  Edit: 'edit',
  MultiEdit: 'edit',
  Write: 'edit',
  NotebookEdit: 'edit',
  Bash: 'command',
  Task: 'agent',
  Agent: 'agent',
  MCP: 'mcp',
}

/** Сколько моделей красится своей краской в полосе долей: дальше - повтор с начала. */
export const MODEL_PAINTS = 4
