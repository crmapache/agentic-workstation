import type { ReactNode } from 'react'

export type TextLinkProps = {
  /** Подсказка: название того, куда ведёт ссылка. */
  title: string
  /** Что сделает нажатие - для скринридера. */
  action: string
  onOpen: () => void
  /** Видимый текст, как его написали. */
  children: ReactNode
}
