import { useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import type { InboxItemWire } from '@agentic-workstation/remote-protocol/inbox-wire-types'
import { Section } from '@agentic-workstation/ui/Section'

import { ListGroup } from '../../../../shell/ListGroup/ListGroup'
import { ListRow } from '../../../../shell/ListRow/ListRow'
import { NoticeRow } from './NoticeRow'

/** Раздел ленты: открытые целиком, закрытые - первыми несколькими и строкой «ещё N». */
export const NoticeSection = ({
  title,
  items,
  folded,
  actions,
  now,
  offset,
  onOpen,
}: {
  title: string
  items: readonly InboxItemWire[]
  /** Сколько строк видно до «ещё N»; нет - все. */
  folded?: number | undefined
  /** Действие над всем разделом справа в его шапке. */
  actions?: ReactNode | undefined
  now: number
  offset: number
  onOpen: (itemId: string) => void
}) => {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(folded === undefined)
  const shown = isOpen || folded === undefined ? items : items.slice(0, folded)

  if (items.length === 0) return null

  return (
    <Section size="sm" title={title} count={items.length} actions={actions}>
      <ListGroup label={title}>
        {shown.map((item) => (
          <NoticeRow
            key={item.id}
            item={item}
            now={now}
            offset={offset}
            onOpen={() => onOpen(item.id)}
          />
        ))}
        {shown.length < items.length && (
          <ListRow
            title={t('notices.showMore', { count: items.length - shown.length })}
            muted
            onClick={() => setIsOpen(true)}
          />
        )}
      </ListGroup>
    </Section>
  )
}
