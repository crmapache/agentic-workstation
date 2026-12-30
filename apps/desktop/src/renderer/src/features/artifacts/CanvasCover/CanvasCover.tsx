import { Frame } from 'lucide-react'

import { useQuery } from '@tanstack/react-query'

import { invoke } from '../../../lib/ipc'
import { QUERY_KEYS } from '../../../state/query-keys'
import styles from './CanvasCover.module.scss'
import type { CanvasCoverProps } from './CanvasCover.types'

/**
 * Обложка холста (ADR 0315): снимок его первого экрана, который сделала проверка при сохранении. Сам холст
 * ради плитки не запускается. Байты ещё на другом компьютере - на месте снимка значок.
 */
export const CanvasCover = ({ card }: CanvasCoverProps) => {
  const { data } = useQuery({
    queryKey: QUERY_KEYS.canvasCover(card.id, card.version),
    queryFn: () => invoke('artifacts:cover', { id: card.id, version: card.version }),
    // Снимок версии не меняется, а не приехавший спрашивается заново с каждым показом плитки.
    staleTime: ({ state }) => (state.data ? Infinity : 0),
    placeholderData: (previous) => previous,
  })

  return (
    <span className={styles.cover}>
      {data ? (
        <img className={styles.picture} src={data} alt="" draggable={false} />
      ) : (
        <Frame className={styles.icon} aria-hidden />
      )}
    </span>
  )
}
