import type { ToolMeta } from '../tool-summary.utils'

export type ToolStatusProps = {
  meta: ToolMeta
  /** Вызов идёт. */
  running: boolean
  /** Вызов идёт и стоит на разрешении человека - «waiting for you» у самого вызова. */
  awaiting: boolean
  /**
   * Модель пишет вызов: сколько строк файла или правки уже написано - «· 214 lines» дышит на месте
   * итога (ADR 0226); 0 - считать нечего, пусто. Нет - вызов дописан.
   */
  writing?: number | undefined
}
