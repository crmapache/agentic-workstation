import { clsx } from 'clsx'
import { Mic, Play, Pause, MicOff, Square, MessageSquareText } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Avatar } from '@agentic-workstation/ui/Avatar'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { RollingLine } from '@agentic-workstation/ui/RollingLine'

import { useCapsule } from '../computer.queries'
import { projectAvatar } from '../../../state/project-avatar.utils'
import { BUTTONS_ALIGN_IGNORE, TWO_ROW_ALIGN_IGNORE } from './Capsule.constants'
import { useCapsuleLine } from './Capsule.hooks'
import styles from './Capsule.module.scss'
import type { PermitAnswerProps, SecretAnswerProps } from './Capsule.types'
import { CapsuleMark } from './parts/CapsuleMark'
import { CapsuleOwner } from './parts/CapsuleOwner'
import { PermitAnswer } from './parts/PermitAnswer'
import { SecretAnswer } from './parts/SecretAnswer'
import { StartsIn } from './parts/StartsIn'

/**
 * Капсула Computer Use внизу экрана (ADR 0057), как у диктовки: экран занял ИИ. Слева - чья это
 * работа (ADR 0253): значок проекта, его имя и провайдер; под ними - знак состояния (CapsuleMark)
 * и строкой, что он делает или говорит, со сменой снизу вверх; справа две кнопки-значка человека:
 * пауза или продолжение и остановка. В звонке с компьютера (ADR 0150) кнопки - звонка: пауза всего
 * звонка и микрофон, остановки нет - звонок кончает трубка. Ждёт человека (ADR 0159) - оранжевая
 * рамка и первой кнопкой «к чату» со светом позвавшего, как у вкладки чата. Вопрос хранилища (ADR
 * 0173) - та же рамка и ответ кнопками прямо здесь, без паузы: капсула фокус не берёт, и
 * клавиатура остаётся у приложения, куда ИИ печатает секрет. Просьба об экране (ADR 0322) - тоже
 * рамка и две кнопки ответа, а в строке проекта - через сколько ИИ начнёт сам, если никого нет. Подсказка у значков в окне ростом с
 * капсулу не всплывёт - знаки общепринятые, имя - для скринридера.
 */
export const Capsule = () => {
  const { t } = useTranslation()
  const { view, control } = useCapsule()
  const line = useCapsuleLine(view)

  if (!view) return null

  const { call, ask, owner, secret, permit } = view
  const isPaused = view.state === 'paused'
  const name = owner?.project.home ? t('projects.home') : (owner?.project.name ?? '')
  const pauseLabel = call
    ? t(isPaused ? 'voice.resume' : 'voice.pause')
    : t(isPaused ? 'computer.capsule.resume' : 'computer.capsule.pause')

  const handlePause = () => void control(isPaused ? 'resume' : 'pause')

  const handleMute = () => void control(call?.muted ? 'unmute' : 'mute')

  const handleStop = () => void control('stop')

  const handleChat = () => void control('chat')

  const handlePermit: PermitAnswerProps['onAnswer'] = (action) => void control(action)

  const handleSecret: SecretAnswerProps['onAnswer'] = (action) => void control(action)

  const startsAt = permit?.startsAt ?? null
  const startNote = startsAt !== null && <StartsIn key={startsAt} startsAt={startsAt} />

  return (
    <div
      className={clsx(
        styles.capsule,
        !owner && styles.unowned,
        (ask || secret || permit) && styles.asking,
      )}
      role="status"
      aria-label={t('computer.capsule.label')}>
      {owner && (
        <span className={styles.sign} data-align-ignore={TWO_ROW_ALIGN_IGNORE}>
          <Avatar
            {...projectAvatar(owner.project.home ? { name, home: true } : { name })}
            size="md"
          />
        </span>
      )}
      <span className={styles.body}>
        {owner && <CapsuleOwner provider={owner.provider} name={name} note={startNote} />}
        <span className={styles.doing}>
          <CapsuleMark view={view} />
          <span className={styles.line}>
            <RollingLine text={line} />
          </span>
        </span>
      </span>
      <span className={styles.buttons} data-align-ignore={BUTTONS_ALIGN_IGNORE}>
        {permit && <PermitAnswer compact={permit.isCompact} onAnswer={handlePermit} />}
        {secret && <SecretAnswer remember={secret.remember} onAnswer={handleSecret} />}
        {ask && !secret && (
          <IconButton
            icon={MessageSquareText}
            label={t('computer.capsule.openChat')}
            call="attention"
            callSince={ask.at}
            onClick={handleChat}
          />
        )}
        {!secret && !permit && (
          <IconButton icon={isPaused ? Play : Pause} label={pauseLabel} onClick={handlePause} />
        )}
        {!permit &&
          (call ? (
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
          ))}
      </span>
    </div>
  )
}
