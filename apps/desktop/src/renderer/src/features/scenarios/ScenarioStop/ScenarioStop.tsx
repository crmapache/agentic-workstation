import clsx from 'clsx'
import { X, Check } from 'lucide-react'

import { Spinner } from '@agentic-workstation/ui/Spinner'

import { RING_TONES, STOP_ICON_SIZE, STOP_ICON_STROKE } from './ScenarioStop.constants'
import styles from './ScenarioStop.module.scss'
import type { ScenarioStopProps } from './ScenarioStop.types'

/**
 * Кружок остановки - один на дорогу карточек прогона и дорогу очереди (ADR 0231): сделанная -
 * галочка, упавшая - крестик, пропущенная - пунктир, остановленная - номер ярче в пунктире, впереди
 * - номер. Текущая - номер ярче и рамка тона, и пока она работает или ждёт, кольцо - Spinner
 * (ADR 0025): дуга бежит по самому кольцу, номер внутри остаётся виден; still - без кольца.
 */
export const ScenarioStop = ({ look, number, here, still = false }: ScenarioStopProps) => {
  const ringTone = here && !still ? RING_TONES[here] : undefined

  return (
    <span
      className={clsx(
        styles.scenarioStop,
        styles[look],
        here && styles.here,
        here && styles[here],
        still && styles.still,
        ringTone && styles.spinning,
      )}>
      {look === 'done' ? (
        <Check size={STOP_ICON_SIZE} strokeWidth={STOP_ICON_STROKE} aria-hidden />
      ) : look === 'failed' ? (
        <X size={STOP_ICON_SIZE} strokeWidth={STOP_ICON_STROKE} aria-hidden />
      ) : (
        number
      )}
      {ringTone && (
        <span className={styles.ring}>
          <Spinner size="around" tone={ringTone} />
        </span>
      )}
    </span>
  )
}
