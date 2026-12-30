import clsx from 'clsx'

import { canvasUrl } from '@shared/artifacts'

import { usePaneBridge } from '../CanvasFrame.hooks'
import styles from '../CanvasFrame.module.scss'
import type { CanvasPaneProps } from '../CanvasFrame.types'
import { MissingPage } from '../../MissingPage/MissingPage'

/**
 * Одна версия холста во фрейме. allow-same-origin ему не дают: без него скрипт прототипа не достаёт ни окна
 * IDE, ни других страниц. Всплывающих окон и alert тоже нет.
 */
export const CanvasPane = (props: CanvasPaneProps) => {
  const { card, version, isCurrent } = props
  const { frame, state, round, handleLoad } = usePaneBridge(props)

  return (
    <>
      <iframe
        key={round}
        ref={frame}
        className={clsx(styles.pane, state === 'ready' && styles.ready)}
        aria-label={card.title}
        src={canvasUrl(card.id, version)}
        sandbox="allow-scripts allow-forms"
        onLoad={handleLoad}
      />
      {isCurrent && state === 'missing' && <MissingPage />}
    </>
  )
}
