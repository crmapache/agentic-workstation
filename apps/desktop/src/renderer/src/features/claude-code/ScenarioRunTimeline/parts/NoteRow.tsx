import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import styles from '../ScenarioRunTimeline.module.scss'
import type { NoteRowProps } from '../ScenarioRunTimeline.types'
import { moveWords, toldTokens } from '../../scenarios-run.utils'
import { RUN_ROW, RUN_NOTE } from '../../ScenarioRunView/ScenarioRunView.constants'
import { MessageBody } from '../../UserMessage/parts/MessageBody'
import { AnsweringLine } from './AnsweringLine'
import { Glance } from './Glance'

/**
 * Слова между шагами - своим блоком, а не строкой шага: главный поток (markdown, и что он
 * передал карточке), человек (как написал - чипами поля, как сообщение в чате; ждут, пока
 * голова занята) и сама панель - переезд прогона на другой аккаунт или ожидание лимита.
 */
export const NoteRow = ({ rowKey, note, isOver, isAnswering }: NoteRowProps) => {
  const { t } = useTranslation()
  const isPerson = note.who === 'person'
  const move = note.who === 'panel' ? note.move : null
  const told = isPerson ? toldTokens(note) : null
  // Только у идущего прогона: кончившийся унёс недошедшие слова с собой.
  const isWaiting = isPerson && !isOver && note.deliveredAt === 0
  const who = isPerson
    ? t('claudeCode.scenarios.run.notes.you')
    : note.who === 'panel'
      ? t('claudeCode.scenarios.run.notes.panel')
      : t('claudeCode.scenarios.run.notes.head')

  return (
    <div className={styles.row} {...{ [RUN_ROW]: rowKey, [RUN_NOTE]: note.at }}>
      <span className={styles.rail} />
      <div
        className={clsx(
          styles.note,
          isPerson && styles.notePerson,
          note.who === 'panel' && styles.notePanel,
          move?.reason === 'limit' && styles.noteLimit,
        )}>
        <span className={styles.noteWho}>{who}</span>
        {move ? (
          <div className={styles.noteText}>{moveWords(t, move)}</div>
        ) : told ? (
          <MessageBody tokens={told} />
        ) : isPerson || note.who === 'panel' ? (
          note.text && <div className={styles.noteText}>{note.text}</div>
        ) : (
          note.text && <Glance text={note.text} />
        )}
        {isWaiting && (
          <span className={styles.noteWaiting}>{t('claudeCode.scenarios.run.notes.waiting')}</span>
        )}
        {note.relayed && (
          <div className={styles.relayed}>
            <span className={styles.relayedLabel}>
              {t('claudeCode.scenarios.run.notes.passedOn')}
            </span>
            <Glance text={note.relayed} />
          </div>
        )}
        {isAnswering && <AnsweringLine text={t('claudeCode.scenarios.run.notes.answering')} />}
      </div>
    </div>
  )
}
