import type { IconButtonSize } from '../IconButton/IconButton.types'

export type HelpButtonProps = {
  /** Подпись кнопки - она же подсказка по наведению. */
  label: string
  /** Заголовок окна справки: о чём она. */
  title: string
  /** Пояснение. Абзацы - через пустую строку. */
  text: string
  closeLabel: string
  /**
   * Размер кнопки - размер ряда, где она стоит (ADR 0227): sm - шапка раздела, карточки, листа и
   * окна, md - шапка вида (её ставит сама PageHeader), touch - телефон (под палец).
   */
  size?: IconButtonSize | undefined
}

/** Что говорит справка, без размера: «?» шапки вида PageHeader рисует сама, ростом с её ряд. */
export type HelpContent = Omit<HelpButtonProps, 'size'>

/** Кусок абзаца справки: простой текст или адрес сайта, который открывается в браузере. */
export type HelpChunk = { kind: 'text' | 'url'; text: string }
