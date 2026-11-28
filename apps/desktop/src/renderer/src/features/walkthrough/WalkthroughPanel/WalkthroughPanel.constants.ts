import { Eraser, Highlighter } from 'lucide-react'

/** Инструменты панели по порядку: значок и ключ подписи (ADR 0138 - один маркер). */
export const PEN_TOOLS = [
  { pen: 'marker', icon: Highlighter, labelKey: 'walkthrough.panel.marker' },
] as const

/** Кнопка «стереть мои пометки» под инструментами. */
export const ERASE_ICON = Eraser
