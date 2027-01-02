/**
 * Что телефон видит о столе IDE сверх проектов (ADR 0259). Поле `desk` инвентаря - и знак того, что
 * IDE принимает второй набор команд: задания, правку трекера и календаря, хранилище, git, Computer
 * Use, вкладки. Нет поля - IDE старше, и телефон этих кнопок не показывает.
 */

/**
 * Computer Use занимает экран (капсула окна): чья работа и что делает. state - working, ready
 * (думает между действиями), held (ждёт, пока человек отпустит мышь), paused, asking - просит экран и
 * ничего не трогает до ответа (ADR 0322). said - последняя фраза модели или её слова о шаге; пусто -
 * сказать нечего. inCall - звонок с экраном: стоп у него нет, трубку кладёт человек.
 */
export type ComputerWire = {
  state: string
  provider: string | null
  project: string
  said: string
  inCall: boolean
  /** Разговор, который держит экран: у него полоса - в живом окошке. Нет поля - IDE старше. */
  conversationId?: string | null | undefined
}

/**
 * tasks и vault - номера перемен: сменился номер - телефон перечитывает открытый экран, как у
 * календаря и трекера (PlanningRevisions). computer null - экран свободен.
 */
export type DeskWire = { tasks: number; vault: number; computer: ComputerWire | null }
