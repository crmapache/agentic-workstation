import { useState } from 'react'
import clsx from 'clsx'
import { Plus, Hourglass, CalendarDays } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SUBTASK_TEXT_MAX } from '@agentic-workstation/remote-protocol/planning-edit-commands'
import type {
  TrackerCardWire,
  TrackerSubtaskWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'
import { Badge } from '@agentic-workstation/ui/Badge'
import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Section } from '@agentic-workstation/ui/Section'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../CardScreen.module.scss'
import { dueText, dueToneOf } from '../../../../lib/due.utils'
import { useCommand } from '../../../../state/commands.hooks'
import { ListGroup } from '../../../../shell/ListGroup/ListGroup'
import { ListRow } from '../../../../shell/ListRow/ListRow'

/** Отметки с телефона и подзадачи, поверх которых они поставлены. */
type Marks = { base: readonly TrackerSubtaskWire[]; done: Record<string, boolean> }

/**
 * Подзадачи карточки строками под палец (ADR 0296): отметить и дописать можно с телефона, день, «ждём»
 * и порядок - за столом. Отметка видна сразу, не дожидаясь новой версии доски: ответ идёт через
 * релей.
 */
export const CardSubtasks = ({
  agentId,
  projectKey,
  card,
  subtasks,
  today,
  editable,
}: {
  agentId: string
  projectKey: string
  card: TrackerCardWire
  subtasks: readonly TrackerSubtaskWire[]
  today: string
  editable: boolean
}) => {
  const { t } = useTranslation()
  const apply = useCommand(agentId, 'tracker.apply')
  const [text, setText] = useState('')
  // Отметки до ответа доски: пришла её новая версия (subtasks) - дальше говорит она.
  const [marks, setMarks] = useState<Marks>({ base: subtasks, done: {} })
  const marked = marks.base === subtasks ? marks.done : {}
  const shown = subtasks.map((one) => ({ ...one, done: marked[one.id] ?? one.done }))
  const done = shown.filter((one) => one.done).length

  if (shown.length === 0 && !editable) return null

  const handleMark = async (one: TrackerSubtaskWire) => {
    // Поверх нынешних отметок, а не тех, что были при нажатии: отметить могли несколько подряд.
    setMarks((now) => ({
      base: subtasks,
      done: { ...(now.base === subtasks && now.done), [one.id]: !one.done },
    }))

    const data = await apply
      .mutateAsync({
        projectKey,
        op: { kind: 'subtask.mark', subtaskId: one.id, done: !one.done },
      })
      .catch(() => null)

    // Отказ: доска осталась прежней, и отметка возвращается вместе с уведомлением о нём.
    if (!data) setMarks((now) => ({ ...now, done: { ...now.done, [one.id]: one.done } }))
  }
  const handleAdd = async () => {
    const said = text.trim()

    if (!said) return

    const data = await apply
      .mutateAsync({ projectKey, op: { kind: 'subtask.add', cardId: card.id, text: said } })
      .catch(() => null)

    if (data) setText('')
  }

  return (
    <Section
      size="sm"
      title={t('tracker.subtasks.title')}
      count={shown.length > 0 ? `${done}/${shown.length}` : undefined}>
      {shown.length > 0 && (
        <ListGroup label={t('tracker.subtasks.title')}>
          {shown.map((one) => (
            <ListRow
              key={one.id}
              title={<span className={clsx(one.done && styles.done)}>{one.text}</span>}
              description={
                !one.done && (one.waits || one.due) ? (
                  <>
                    {one.waits && (
                      <Badge
                        tone="warning"
                        variant="status"
                        icon={Hourglass}
                        iconLabel={t('tracker.waitsTitle')}>
                        {one.waits}
                      </Badge>
                    )}
                    {one.due && (
                      <Badge
                        tone={dueToneOf(one.due, today, false)}
                        variant="status"
                        icon={CalendarDays}>
                        {dueText(t, one.due, today, card.clock)}
                      </Badge>
                    )}
                  </>
                ) : undefined
              }
              leading={
                <span className={styles.check}>
                  <ChoiceMark shape="square" checked={one.done} tone="success" />
                </span>
              }
              muted={one.done}
              wrap
              markFirstLine
              checked={editable ? one.done : undefined}
              onClick={editable ? () => void handleMark(one) : undefined}
            />
          ))}
        </ListGroup>
      )}
      {editable && (
        <form
          className={styles.newSubtask}
          onSubmit={(event) => {
            event.preventDefault()
            void handleAdd()
          }}>
          <span className={styles.newSubtaskField}>
            <TextField
              size="touch"
              label={t('tracker.subtasks.add')}
              hideLabel
              placeholder={t('tracker.subtasks.add')}
              maxLength={SUBTASK_TEXT_MAX}
              value={text}
              onChange={setText}
            />
          </span>
          <IconButton
            type="submit"
            size="touch"
            icon={Plus}
            label={t('tracker.subtasks.add')}
            disabled={!text.trim() || apply.isPending}
          />
        </form>
      )}
    </Section>
  )
}
