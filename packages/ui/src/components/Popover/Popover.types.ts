import type { Ref, ReactNode, ToggleEventHandler } from 'react'

/**
 * md, lg, xl - своей ширины; field - шириной с поле, которое её открыло (SelectField); content -
 * по содержимому, не шире md (короткое меню сбоку, MenuSubmenu).
 */
export type PopoverWidth = 'md' | 'lg' | 'xl' | 'field' | 'content'

/**
 * Где встаёт панель: под кнопкой, которая её открыла (меню проекта, ветки), под ней же, но краем к
 * её правому краю (anchorEnd: список шире поля у правого края зоны растёт над своей зоной, а не над
 * соседней), сверху по центру окна - у панели, которую открывают и сочетанием клавиш (поиск везде),
 * или сбоку от пункта меню, который её открыл (MenuSubmenu).
 */
export type PopoverPlacement = 'anchor' | 'anchorEnd' | 'top' | 'side'

/**
 * Кто закрывает панель. auto - браузер: клик мимо и Esc. manual - тот, кто открыл: список под
 * полем ввода (useFieldPopover), где нажатие по самому полю - не клик мимо.
 */
export type PopoverDismiss = 'auto' | 'manual'

export type PopoverProps = {
  id: string
  ref: Ref<HTMLDivElement>
  onToggle?: ToggleEventHandler<HTMLDivElement> | undefined
  dismiss?: PopoverDismiss
  width?: PopoverWidth
  placement?: PopoverPlacement
  children: ReactNode
}
