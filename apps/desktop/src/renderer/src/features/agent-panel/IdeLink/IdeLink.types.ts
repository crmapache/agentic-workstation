import type { ReactNode } from 'react'

import type { IdeAddress } from '@shared/ide-address'

/**
 * Куда ведёт адрес: open - предмет на месте; gone - его удалили; away - он есть, но здесь его не открыть
 * (проекта нет на этом компьютере). title - подсказка: название или почему не открыть.
 */
export type LinkPlace =
  | { state: 'open'; title: string; action: string; open: () => void }
  | { state: 'gone' | 'away'; title: string }

export type IdeLinkProps = {
  address: IdeAddress
  /** Видимый текст: адрес, как его написали, или подпись ссылки. */
  children: ReactNode
}

export type PlaceProps = { id: string; children: ReactNode }

/** null - ещё не известно, что там: стоит просто текст. */
export type PlaceTextProps = { place: LinkPlace | null; children: ReactNode }
