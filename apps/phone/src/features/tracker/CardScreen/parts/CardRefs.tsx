import { useTranslation } from 'react-i18next'

import type { TrackerRefWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'
import { Section } from '@agentic-workstation/ui/Section'

import styles from '../CardScreen.module.scss'
import { ListGroup } from '../../../../shell/ListGroup/ListGroup'
import { ListRow } from '../../../../shell/ListRow/ListRow'

/**
 * Связанные карточки разделом (ADR 0230): кого карточка ждёт или кто ждёт её. Отметка - можно ли
 * её уже не ждать; нажатие открывает её экран. За ними - обстоятельства, которых она ждёт (ADR
 * 0274), словами: с телефона их только читают.
 */
export const CardRefs = ({
  title,
  count,
  refs,
  obstacles = [],
  onOpen,
}: {
  title: string
  count: string
  refs: readonly TrackerRefWire[]
  obstacles?: readonly { text: string; done: boolean }[] | undefined
  onOpen: (cardId: string) => void
}) => {
  const { t } = useTranslation()

  if (refs.length + obstacles.length === 0) return null

  return (
    <Section size="sm" title={title} count={count}>
      <ListGroup label={title}>
        {refs.map((ref) => (
          <ListRow
            key={ref.id}
            title={
              <>
                {ref.number !== null && <span className={styles.number}>{`#${ref.number}`}</span>}
                {ref.title || t('tracker.noTitle')}
              </>
            }
            leading={
              <span className={styles.check}>
                <ChoiceMark shape="square" checked={ref.done} tone="success" />
              </span>
            }
            muted={ref.done}
            onClick={() => onOpen(ref.id)}
          />
        ))}
        {obstacles.map((one, index) => (
          <ListRow
            key={`obstacle-${index}`}
            title={one.text}
            leading={
              <span className={styles.check}>
                <ChoiceMark shape="square" checked={one.done} tone="success" />
              </span>
            }
            muted={one.done}
            wrap
            markFirstLine
          />
        ))}
      </ListGroup>
    </Section>
  )
}
