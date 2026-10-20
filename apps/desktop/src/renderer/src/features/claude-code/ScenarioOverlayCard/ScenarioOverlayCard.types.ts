import type { ReactNode } from 'react'

export type ScenarioOverlayCardProps = {
  title: string
  /** Строка под заголовком: имя сценария, «adding one». */
  subtitle?: string | undefined
  /** Слева в подвале: что случится по кнопке. */
  note?: ReactNode | undefined
  /** Кнопки справа в подвале; подтверждение - Button type="submit". Нет - подвала нет. */
  actions?: ReactNode | undefined
  children: ReactNode
  /** Enter в поле и кнопка submit. Нет - Enter ничего не отправляет. */
  onSubmit?: (() => void) | undefined
  /** Крестик и Esc. */
  onClose: () => void
}
