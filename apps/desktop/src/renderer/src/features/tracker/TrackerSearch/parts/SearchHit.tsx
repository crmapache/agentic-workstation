import { Lock, CirclePlay } from 'lucide-react'

import { wordRanges, titleRanges } from '@shared/tracker-search'
import { numberedTitle } from '@shared/tracker-text'

import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'
import { ListBoxOption } from '@agentic-workstation/ui/ListBoxOption'

import { SNIPPET_ICONS } from '../TrackerSearch.constants'
import type { SearchHitProps } from '../TrackerSearch.types'

/**
 * Найденная карточка строкой: состояние тем же знаком, что на доске (галочка, замок у ждущей, «в
 * работе»), номер с заголовком, путь по доске и, если запрос нашёлся не в заголовке, кусок описания,
 * обстоятельства или комментария с ним.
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
              icon: SNIPPET_ICONS[snippet.place],
            }
          : undefined
      }
    />
  )
}
