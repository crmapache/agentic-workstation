import { Mic, Play, Pause, MicOff, Square } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'
import { RollingLine } from '@agentic-workstation/ui/RollingLine'
import { Spinner } from '@agentic-workstation/ui/Spinner'

import { useCapsule } from '../computer.queries'
import { useCapsuleLine } from './Capsule.hooks'
import styles from './Capsule.module.scss'

/**
 * Капсула Computer Use внизу экрана (ADR 0057), как у диктовки: ИИ держит компьютер - знак
 * состояния (действует - крутится, думает - тёплая точка, пауза - серая), строкой - что он
 * делает или говорит, со сменой снизу вверх, и две кнопки-значка человека: пауза или
 * продолжение и остановка. В звонке с компьютера (ADR 0150) кнопки - звонка: пауза всего звонка и
 * микрофон, остановки нет - звонок кончает трубка. Подсказка у значков в окне ростом с капсулу не
 * всплывёт - знаки общепринятые, имя - для скринридера.
 */
export const Capsule = () => {
  const { t } = useTranslation()
  const { view, control } = useCapsule()
  const line = useCapsuleLine(view)

  if (!view) return null

  const { call } = view
  const isPaused = view.state === 'paused'
  const pauseLabel = call
    ? t(isPaused ? 'voice.resume' : 'voice.pause')
    : t(isPaused ? 'computer.capsule.resume' : 'computer.capsule.pause')

  const handlePause = () => void control(isPaused ? 'resume' : 'pause')

  const handleMute = () => void control(call?.muted ? 'unmute' : 'mute')

  const handleStop = () => void control('stop')

  return (
    <div className={styles.capsule} role="status" aria-label={t('computer.capsule.label')}>
      <span className={styles.mark} aria-hidden>
        {view.state === 'working' ? (
          <Spinner tone="warning" />
        ) : (
          <span className={isPaused ? styles.dotPaused : styles.dot} />
        )}
      </span>
      <span className={styles.line}>
        <RollingLine text={line} />
      </span>
      <IconButton icon={isPaused ? Play : Pause} label={pauseLabel} onClick={handlePause} />
      {call ? (
        <IconButton
          icon={call.muted ? MicOff : Mic}
          label={call.muted ? t('voice.unmute') : t('voice.mute')}
          active={call.muted}
          onClick={handleMute}
        />
      ) : (
        <IconButton
          icon={Square}
          variant="danger"
          label={t('computer.capsule.stop')}
          onClick={handleStop}
        />
      )}
    </div>
  )
}
