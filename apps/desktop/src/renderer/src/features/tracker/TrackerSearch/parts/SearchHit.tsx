import { Lock, AlignLeft, CirclePlay, MessageSquare } from 'lucide-react'

import { numberedTitle } from '@shared/tracker-link'
import { wordRanges, titleRanges } from '@shared/tracker-search'

import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'
import { ListBoxOption } from '@agentic-workstation/ui/ListBoxOption'

import type { SearchHitProps } from '../TrackerSearch.types'

/**
 * Найденная карточка строкой: состояние тем же знаком, что на доске (галочка, замок у ждущей, «в
 * работе»), номер с заголовком, путь по доске и, если запрос нашёлся не в заголовке, кусок описания
 * или комментария с ним.
 */
export const SearchHit = ({ found, words, ...option }: SearchHitProps) => {
  const { card, path, snippet } = found
  const icon = card.blocked ? Lock : card.doing ? CirclePlay : undefined

  return (
    <ListBoxOption
      {...option}
      size="tall"
      icon={icon}
      leading={icon ? undefined : <ChoiceMark shape="square" checked={card.done} tone="success" />}
      label={numberedTitle(card)}
      highlight={titleRanges(card, words)}
      dimmed={card.done}
      description={path}
      snippet={
        snippet
          ? {
              text: snippet.text,
              highlight: wordRanges(snippet.text, words),
              icon: snippet.place === 'comment' ? MessageSquare : AlignLeft,
            }
          : undefined
      }
    />
  )
}
