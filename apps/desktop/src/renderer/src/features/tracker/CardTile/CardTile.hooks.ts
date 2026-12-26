import type { MouseEvent, KeyboardEvent } from 'react'
import {
  Link,
  Send,
  Hammer,
  Pencil,
  Trash2,
  ArrowUp,
  ArrowDown,
  CalendarX,
  ArrowRight,
  CirclePlay,
  CirclePause,
  CalendarDays,
  CalendarArrowUp,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { ProviderId } from '@shared/providers'
import type { TrackerCard } from '@shared/tracker'
import { mondayOf, shiftDate, dayGroupId, dayGroupOf } from '@shared/tracker-days'
import { cardChip, cardLink } from '@shared/tracker-link'
import { canSendCard } from '@shared/tracker-queue-plan'

import { useTrackerActions } from '../tracker.actions'
import { useTrackerStore } from '../tracker.store'
import type { ActionItem, ActionLeaf, ActionBranch } from '../ActionsMenu/ActionsMenu.types'
import { useBoard } from '../Board/Board.context'
import { isoDay } from '../../../lib/dates.utils'
import { PROVIDER_ICONS, PROVIDER_LABEL_KEYS } from '../../../lib/provider-panels.constants'
import { useChatTargets } from '../../../state/chat-targets.hooks'
import { useChipLink } from '../../../state/chip-link.hooks'
import type { CardMenuArgs } from './CardTile.types'

/**
 * Карточка в чат ИИ (ADR 0113). «Implement» - чипом в новый чат выбранного провайдера: панель
 * показывается, карточка начинает свой разговор (пустая вкладка - она и есть), отправляет
 * человек; сама карточка сразу «в работе» (ADR 0158) - работу по ней начали. «Copy link» -
 * ссылкой в буфер, и живым чипом для поля любого чата IDE.
 */
const useCardChat = (card: TrackerCard) => {
  const { t } = useTranslation()
  const copy = useChipLink()
  const chat = useChatTargets()
  const { apply } = useTrackerActions()

  const implement = (provider: ProviderId) => {
    if (!chat.hand) return

    chat.hand(provider, cardChip(card))
    // Уже отмеченную не трогаем: пустая правка встала бы в очередь облака зря.
    if (!card.doing) void apply({ kind: 'card.update', id: card.id, fields: { doing: true } })
  }
  const copyLink = () =>
    void copy(cardChip(card), cardLink(card.id), t('tracker.card.linkNotCopied'))
  const targets: ActionLeaf[] = chat.targets.map(({ provider, missing }) => ({
    key: provider,
    icon: PROVIDER_ICONS[provider],
    label: t(PROVIDER_LABEL_KEYS[provider]),
    description: missing ? t('common.notInstalled') : undefined,
    disabled: missing,
    onSelect: () => implement(provider),
  }))

  return { targets, copyLink }
}

const stop = (event: MouseEvent) => event.stopPropagation()

/**
 * Поведение карточки на доске - одно у полной плитки и мелкой (CompactCard): нажатие открывает её
 * окно, движение переносит, галочка отмечает, Alt+стрелки сдвигают на шаг. Заголовок - кнопка для
 * клавиатуры: открывает сам и не даёт нажатию дойти до плитки, иначе окно открывалось бы дважды.
 */
export const useCardParts = (card: TrackerCard) => {
  const { press, draggingId, reveal, moveBy } = useBoard()
  const { apply } = useTrackerActions()
  const edit = useTrackerStore((state) => state.edit)
  const isPointed = useTrackerStore((state) => state.pointed === card.id)
  const source = { kind: 'card' as const, id: card.id }

  const handleOpen = () => edit({ kind: 'card', cardId: card.id })
  const handleTitleClick = (event: MouseEvent) => {
    event.stopPropagation()
    handleOpen()
  }
  const handleToggle = (event: MouseEvent) => {
    event.stopPropagation()
    void apply({ kind: 'card.update', id: card.id, fields: { done: !card.done } })
  }
  const handleKey = (event: KeyboardEvent) => {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return

    event.preventDefault()
    moveBy(source, event.key === 'ArrowUp' ? -1 : 1)
  }

  return {
    isLit: isPointed || reveal?.cardId === card.id,
    isDragging: draggingId === card.id,
    frame: {
      onMouseDown: (event: MouseEvent<HTMLElement>) => press(event, source),
      onClick: handleOpen,
    },
    titleButton: { onClick: handleTitleClick, onKeyDown: handleKey },
    checkButton: { onMouseDown: stop, onClick: handleToggle },
  }
}

/**
 * Перенос карточки недельного листа на другой день из меню: завтра, понедельник следующей недели
 * или без срока. У колонки канбана дней нет - null.
 */
const useDayMoves = ({ card, groupId }: CardMenuArgs): ActionBranch | null => {
  const { t } = useTranslation()
  const { today } = useBoard()
  const { apply } = useTrackerActions()
  const light = useTrackerStore((state) => state.light)
  const listId = dayGroupOf(groupId)?.listId

  if (!listId) return null

  const now = isoDay(today)
  const moveTo = async (date: string | null) => {
    const { ok } = await apply({
      kind: 'card.move',
      id: card.id,
      groupId: dayGroupId(listId, date),
      beforeId: null,
    })

    if (ok) light(card.id)
  }

  return {
    key: 'day',
    icon: CalendarDays,
    label: t('tracker.card.moveTo'),
    menuLabel: t('tracker.card.moveTo'),
    disabled: card.lock !== null,
    items: [
      {
        key: 'tomorrow',
        icon: ArrowRight,
        label: t('tracker.due.tomorrow'),
        onSelect: () => void moveTo(shiftDate(now, 1)),
      },
      {
        key: 'nextWeek',
        icon: CalendarArrowUp,
        label: t('tracker.card.nextWeek'),
        onSelect: () => void moveTo(shiftDate(mondayOf(now), 7)),
      },
      {
        key: 'noDate',
        icon: CalendarX,
        label: t('tracker.week.noDate'),
        disabled: card.due === null,
        onSelect: () => void moveTo(null),
      },
    ],
  }
}

/**
 * Меню «⋯» карточки: открыть, отметка «в работе» (ADR 0158: у сделанной она открывает карточку
 * снова), на недельном листе - другой день, сделать руками ИИ, очередь, ссылка, сдвиг на шаг вверх или вниз и удаление. Ждущая
 * (ADR 0230) недоступна: «в работе» - пока не сделано то, чего она ждёт, а в очередь она уходит,
 * если очередь сделает это раньше неё.
 */
export const useCardMenu = ({ card, groupId }: CardMenuArgs): ActionItem[] => {
  const { t } = useTranslation()
  const { moveBy } = useBoard()
  const { apply } = useTrackerActions()
  const edit = useTrackerStore((state) => state.edit)
  const openSend = useTrackerStore((state) => state.openSend)
  const { targets, copyLink } = useCardChat(card)
  const dayMoves = useDayMoves({ card, groupId })
  const source = { kind: 'card' as const, id: card.id }

  return [
    {
      key: 'edit',
      icon: Pencil,
      label: t('tracker.card.edit'),
      onSelect: () => edit({ kind: 'card', cardId: card.id }),
    },
    {
      key: 'doing',
      icon: card.doing ? CirclePause : CirclePlay,
      label: card.doing ? t('tracker.card.markNotDoing') : t('tracker.card.markDoing'),
      disabled: card.blocked && !card.doing,
      onSelect: () =>
        void apply({ kind: 'card.update', id: card.id, fields: { doing: !card.doing } }),
    },
    ...(dayMoves ? [dayMoves] : []),
    {
      key: 'implement',
      icon: Hammer,
      label: t('tracker.card.implement'),
      menuLabel: t('tracker.card.implementWith'),
      // Ждущую в работу не берут: «Implement» отметил бы её «в работе», а ей рано.
      disabled: card.blocked,
      items: targets,
    },
    {
      key: 'send',
      icon: Send,
      label: t('tracker.card.send'),
      // Уже стоящая в очереди второй раз не уходит, ждущая - только в очередь, где стоят все, кого
      // она ждёт: в остальном главный процесс откажет.
      disabled: !canSendCard(card),
      onSelect: () => openSend({ kind: 'card', cardId: card.id }),
    },
    { key: 'link', icon: Link, label: t('tracker.card.copyLink'), onSelect: copyLink },
    {
      key: 'back',
      icon: ArrowUp,
      label: t('tracker.card.moveUp'),
      onSelect: () => moveBy(source, -1),
    },
    {
      key: 'forward',
      icon: ArrowDown,
      label: t('tracker.card.moveDown'),
      onSelect: () => moveBy(source, 1),
    },
    {
      key: 'delete',
      icon: Trash2,
      label: t('tracker.card.delete'),
      danger: true,
      onSelect: () => void apply({ kind: 'card.delete', id: card.id }),
    },
  ]
}
