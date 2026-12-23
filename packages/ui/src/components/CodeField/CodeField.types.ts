import type { Ref } from 'react'

export type CodeFieldProps = {
  /** Имя поля для скринридера: «Code from the email». Видимого имени нет - клетки говорят сами. */
  label: string
  /** Набранные цифры, без пробелов. */
  value: string
  /** Только цифры и не длиннее length: чужие знаки и лишнее поле убирает само. */
  onChange: (value: string) => void
  /** Сколько цифр в коде; больше четырёх - клетки стоят двумя группами. */
  length?: number | undefined
  disabled?: boolean | undefined
  /** Код не подошёл: рамки цветом ошибки. Слова об этом пишет вызывающий рядом. */
  invalid?: boolean | undefined
  autoFocus?: boolean | undefined
  ref?: Ref<HTMLInputElement> | undefined
}
