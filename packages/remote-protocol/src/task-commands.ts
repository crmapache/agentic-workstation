import { z } from 'zod'

import { ID, TEXT, ITEM_ID, PROJECT_KEY } from './command-fields'

/**
 * Задания по расписанию и поручения с телефона (ADR 0259): список проекта, прогон целиком и
 * управление - теми же действиями, что у вида Tasks окна. Завести задание, поменять его текст,
 * ритм и режим разрешений - за столом: это форма на экран, а не кнопка.
 *
 * - tasks.list - задания проекта и их прогоны, новые первыми.
 * - tasks.run - прогон с отчётом; tasks.log - его разговор лентой, как журнал шага сценария.
 * - tasks.runNow - запустить сейчас; идёт прогон - встаёт за ним. skipNext - пропустить ближайший
 *   срок или вернуть его. wake - разбудить спящее поручение.
 * - tasks.resume - продолжить оборванный прогон, again - то же заново, tell - свои слова прогону.
 * - tasks.openChat - разговор прогона вкладкой панели; ответ - куда телефону перейти.
 */
export const TASK_ARGS = {
  'tasks.list': z.object({ projectKey: PROJECT_KEY }),
  'tasks.run': z.object({ runId: ID }),
  'tasks.log': z.object({ runId: ID, before: ITEM_ID.optional() }),
  'tasks.runNow': z.object({ taskId: ID }),
  'tasks.setEnabled': z.object({ taskId: ID, enabled: z.boolean() }),
  'tasks.skipNext': z.object({ taskId: ID, skip: z.boolean() }),
  'tasks.stop': z.object({ runId: ID }),
  'tasks.tell': z.object({ runId: ID, text: TEXT }),
  'tasks.resume': z.object({ runId: ID }),
  'tasks.again': z.object({ runId: ID }),
  'tasks.wake': z.object({ runId: ID }),
  'tasks.openChat': z.object({ runId: ID }),
} as const

/** Чтение - на каждую перемену прогонов (ход, отчёт), кнопки нажимает палец. */
export const TASK_LIMITS: Readonly<Record<keyof typeof TASK_ARGS, number>> = {
  'tasks.list': 60,
  'tasks.run': 60,
  'tasks.log': 30,
  'tasks.runNow': 10,
  'tasks.setEnabled': 20,
  'tasks.skipNext': 20,
  'tasks.stop': 20,
  'tasks.tell': 10,
  'tasks.resume': 10,
  'tasks.again': 10,
  'tasks.wake': 10,
  'tasks.openChat': 10,
}
