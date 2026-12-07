import { clsx } from 'clsx'
import {
  Mic,
  Play,
  Pause,
  MicOff,
  Square,
  MessageSquareText,
  MessageCircleQuestionMark,
} from 'lucide-react'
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
 * микрофон, остановки нет - звонок кончает трубка. Ждёт человека (ADR 0159) - знак вопроса,
 * оранжевая рамка и первой кнопка «к чату» со светом позвавшего, как у вкладки чата. Подсказка у
 * значков в окне ростом с капсулу не всплывёт - знаки общепринятые, имя - для скринридера.
 */
export const Capsule = () => {
  const { t } = useTranslation()
  const { view, control } = useCapsule()
  const line = useCapsuleLine(view)

  if (!view) return null

  const { call, ask } = view
  const isPaused = view.state === 'paused'
  const pauseLabel = call
    ? t(isPaused ? 'voice.resume' : 'voice.pause')
    : t(isPaused ? 'computer.capsule.resume' : 'computer.capsule.pause')

  const handlePause = () => void control(isPaused ? 'resume' : 'pause')

  const handleMute = () => void control(call?.muted ? 'unmute' : 'mute')

  const handleStop = () => void control('stop')

  const handleChat = () => void control('chat')

  return (
    <div
      className={clsx(styles.capsule, ask && styles.asking)}
      role="status"
      aria-label={t('computer.capsule.label')}>
      <span className={styles.mark} aria-hidden>
        {ask ? (
          <MessageCircleQuestionMark className={styles.askIcon} />
        ) : view.state === 'working' ? (
          <Spinner tone="warning" />
        ) : (
          <span className={isPaused ? styles.dotPaused : styles.dot} />
        )}
      </span>
      <span className={styles.line}>
        <RollingLine text={line} />
      </span>
      {ask && (
        <IconButton
          icon={MessageSquareText}
          label={t('computer.capsule.openChat')}
          call="attention"
          callSince={ask.at}
          onClick={handleChat}
        />
      )}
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
