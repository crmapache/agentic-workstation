import type { ReactNode } from 'react'

export type ListBoxProps = {
  /** id из useListBox: на него ссылается поле поиска (aria-controls). */
  id: string
  /** Подпись для скринридера: что в списке. */
  label: string
  /** Варианты - ListBoxOption, группы с заголовком - MenuSection. */
  children: ReactNode
}

/** Номер варианта, на который ведёт клавиша; null - клавиша не списка, её разбирает поле. */
export type NextActiveIndex = (key: string, current: number, count: number) => number | null
