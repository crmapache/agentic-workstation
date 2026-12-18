import type { LucideIcon } from 'lucide-react'

export type TabsItem<TabId extends string> = {
  id: TabId
  label: string
  icon?: LucideIcon | undefined
  /**
   * Счётчик после подписи (сколько нашлось в разделе). Стоит с нуля, а не появляется с
   * первым числом: вкладка не меняет ширину под указателем. Ноль тусклый, число - ярче.
   */
  count?: number | undefined
  /**
   * Счётчик только что вырос: номер вспышки, пока она горит (0 или нет - не горит). Новый
   * номер перезапускает её - счёт мог вырасти ещё раз посреди вспышки. Держит вызывающий.
   */
  flash?: number | undefined
  /** Подсказка над вкладкой - клавиша раздела: имя и так на ней. */
  hint?: string | undefined
  /**
   * Точка за подписью: в разделе ждёт что-то, о чём стоит знать, но числа нет (вышла новая
   * версия IDE). В столбце - у правого края пункта.
   */
  mark?: TabsMark | undefined
}

/**
 * Точка вкладки. tone - цвет, как точка тона уведомления в углу: accent - ждёт решения, danger -
 * сбой. label - смысл точки для скринридера: глазами его видно по разделу.
 */
export type TabsMark = { tone: TabsMarkTone; label: string }

export type TabsMarkTone = 'accent' | 'danger'

export type TabsProps<TabId extends string> = {
  /** Подпись ряда для скринридера: что переключают вкладки. */
  label: string
  items: readonly TabsItem<TabId>[]
  /** Выбранная вкладка. Её содержимое рисует тот, кто поставил Tabs. */
  value: TabId
  onChange: (id: TabId) => void
  /**
   * Ряд на всю ширину родителя: выбор режима над тем, что он меняет. Вкладки делят поровну
   * любой ряд - и растянутый раскладкой без этого флага.
   */
  fill?: boolean | undefined
  /**
   * vertical - меню разделов столбцом сбоку (окно настроек): во всю ширину колонки, подпись
   * от левого края, стрелки вверх и вниз. По умолчанию - ряд.
   */
  orientation?: TabsOrientation | undefined
}

export type TabsOrientation = 'horizontal' | 'vertical'
