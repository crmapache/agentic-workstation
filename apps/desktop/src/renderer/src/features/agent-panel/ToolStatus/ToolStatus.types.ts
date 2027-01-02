import type { ComputerWait } from '@shared/computer'

import type { ToolMeta } from '../tool-summary.utils'

export type ToolStatusProps = {
  meta: ToolMeta
  /** Вызов идёт. */
  running: boolean
  /** Вызов идёт и стоит на разрешении человека - «waiting for you» у самого вызова. */
  awaiting: boolean
  /** Вызов Computer Use ждёт человека за компьютером (ADR 0322); нет или null - не ждёт. */
  wait?: ComputerWait | null | undefined
  /**
   * Модель пишет вызов: сколько строк файла или правки уже написано - «· 214 lines» дышит на месте
   * итога (ADR 0226); 0 - считать нечего, пусто. Нет - вызов дописан.
   */
  writing?: number | undefined
}
