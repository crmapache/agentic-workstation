import { useRef, useState } from 'react'
import clsx from 'clsx'

import { START } from './CanvasFrame.constants'
import styles from './CanvasFrame.module.scss'
import type { CanvasPlace, CanvasFrameProps } from './CanvasFrame.types'
import { CanvasPane } from './parts/CanvasPane'

/**
 * Холст перед человеком (ADR 0315). Новая версия грузится под прежней и сменяет её готовой: листая
 * версии, видишь разницу, а не вспышку пустого окна между ними.
 */
export const CanvasFrame = ({ card, version, width, isShown }: CanvasFrameProps) => {
  const [ready, setReady] = useState<string | null>(null)
  const placeRef = useRef<CanvasPlace>(START)
  const versions = ready !== null && ready !== version ? [ready, version] : [version]

  return (
    <div className={clsx(styles.stage, styles[width])} hidden={!isShown}>
      {versions.map((one) => (
        <CanvasPane
          key={one}
          card={card}
          version={one}
          placeRef={placeRef}
          isCurrent={one === version}
          onReady={setReady}
        />
      ))}
    </div>
  )
}
