import type { CSSProperties } from 'react'
import { useRef } from 'react'
import clsx from 'clsx'

import { AgentPointer } from '../AgentPointer/AgentPointer'
import { useLiveCanvas } from './LiveScreen.hooks'
import styles from './LiveScreen.module.scss'
import type { LiveScreenProps } from './LiveScreen.types'

/**
 * Живая картинка работы ИИ (ADR 0310): кадры страницы или экрана из feed и стрелка ИИ поверх, если
 * её нет в самом кадре. Ею же показывается запись и её обложка. Рамку, подпись и кнопки ставит
 * карточка вокруг. Неподвижная картинка - Lightbox или img, не она.
 */
export const LiveScreen = ({
  feed,
  label,
  size = 'inline',
  dimmed = false,
  tone = 'computer',
}: LiveScreenProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { pointer, ratio } = useLiveCanvas(canvasRef, feed)
  const shape = { '--live-ratio': ratio } as CSSProperties
  const place = pointer && {
    '--live-x': `${pointer.x * 100}%`,
    '--live-y': `${pointer.y * 100}%`,
  }

  return (
    <div
      className={clsx(styles.screen, styles[size], dimmed && styles.dimmed)}
      // eslint-disable-next-line no-restricted-syntax -- форма кадра: у каждой страницы своя
      style={shape}>
      <div className={styles.picture}>
        <canvas ref={canvasRef} role="img" aria-label={label} className={styles.canvas} />
        {place && size !== 'thumb' && (
          // eslint-disable-next-line no-restricted-syntax -- стрелка едет за рукой ИИ
          <span className={styles.pointer} style={place as CSSProperties}>
            <AgentPointer tone={tone} press={pointer.presses} />
          </span>
        )}
      </div>
    </div>
  )
}
