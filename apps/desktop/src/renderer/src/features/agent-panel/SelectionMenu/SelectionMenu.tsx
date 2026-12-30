import { useRef, useState, useLayoutEffect } from 'react'
import type { MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Plus, Minus, Quote, GitFork } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { DraftChip } from '@shared/message-draft'

import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import { useComposerStore } from '../composer.store'
import { useConversationActions } from '../conversation-actions.hooks'
import { quotesOf, EMPTY_DRAFT } from '../draft.utils'
import { usePanelCapabilities } from '../panel.queries'
import { usePanelStore } from '../panel.store'
import { MENU_GAP_PX } from './SelectionMenu.constants'
import { useFeedSelection } from './SelectionMenu.hooks'
import styles from './SelectionMenu.module.scss'
import type { QuoteMark, SelectionMenuProps } from './SelectionMenu.types'
import { menuPlace, itemIdOfRow, forkPointAfter } from './SelectionMenu.utils'

/** Нажатие до потери выделения: на mousedown, и выделение не снимается. */
const keepSelection = (event: MouseEvent) => event.preventDefault()

/**
 * Меню у выделенного в ленте (как в ACC): Quote кладёт выделенное чипом цитаты в поле, плюс и
 * минус - цитатой со знаком на своей строке («да» и «нет» на пункт ответа, просьба владельца),
 * Fork (если провайдер умеет форк) - новая вкладка с разговором до конца хода, где
 * выделили, и цитатой над полем.
 * Копировать умеет и так Cmd+C - отдельной кнопки нет.
 */
export const SelectionMenu = ({ areaRef, conversation, items }: SelectionMenuProps) => {
  const { t } = useTranslation()
  const { fork } = useConversationActions()
  // Форк с выделенного места - только у провайдера, который режет разговор по сообщению.
  const { fork: offersFork, forkAtMessage } = usePanelCapabilities()
  const canFork = offersFork && forkAtMessage
  const insertChip = usePanelStore((store) => store.insertChip)
  const insertLine = usePanelStore((store) => store.insertLine)
  const { selection, clear } = useFeedSelection(areaRef)
  const menuRef = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const menu = menuRef.current

    if (!menu || !selection) return

    const { width, height } = menu.getBoundingClientRect()

    setPlace(
      menuPlace(selection.rect, { width, height }, { width: window.innerWidth }, MENU_GAP_PX),
    )
  }, [selection])

  if (!selection) return null

  /** Выделенное чипом цитаты; меню и выделение своё отработали. */
  const takeQuote = (): DraftChip => {
    const draft = useComposerStore.getState().drafts[conversation.id] ?? EMPTY_DRAFT
    const number =
      draft.tokens.filter((token) => token.kind === 'chip' && token.chip.kind === 'quote').length +
      1

    // Сначала снять выделение в ленте: вставка ставит каретку в поле, и снятое после
    // выделение увело бы её в конец.
    window.getSelection()?.removeAllRanges()
    clear()

    // Откуда цитата - id элемента, а не строки: строка группы меняет id, когда выше
    // приходит страница истории, а элемент - нет.
    return {
      kind: 'quote',
      value: `ref${number}`,
      text: selection.text,
      source: itemIdOfRow(selection.rowId) || undefined,
    }
  }

  const handleQuote = () => insertChip(conversation.id, takeQuote())

  const handleMark = (mark: QuoteMark) =>
    insertLine(conversation.id, [
      { kind: 'chip', chip: takeQuote() },
      { kind: 'text', value: ` ${mark}` },
    ])

  const handleFork = () => {
    void fork(conversation.id, forkPointAfter(items, selection.rowId), {
      tokens: [],
      quotes: quotesOf([selection.text]),
    })
    window.getSelection()?.removeAllRanges()
    clear()
  }

  return createPortal(
    <div
      ref={menuRef}
      role="toolbar"
      aria-label={t('agentPanel.selection.label')}
      className={styles.selectionMenu}
      data-placed={place ? '' : undefined}
      // eslint-disable-next-line no-restricted-syntax -- место выделения меряется в рантайме
      style={place ?? undefined}>
      <Button
        size="sm"
        variant="ghost"
        icon={Quote}
        onMouseDown={keepSelection}
        onClick={handleQuote}>
        {t('agentPanel.selection.quote')}
      </Button>
      <IconButton
        size="sm"
        icon={Plus}
        label={t('agentPanel.selection.quotePlus')}
        tooltipPlacement="top"
        onMouseDown={keepSelection}
        onClick={() => handleMark('+')}
      />
      <IconButton
        size="sm"
        icon={Minus}
        label={t('agentPanel.selection.quoteMinus')}
        tooltipPlacement="top"
        onMouseDown={keepSelection}
        onClick={() => handleMark('-')}
      />
      {canFork && (
        <Button
          size="sm"
          variant="ghost"
          icon={GitFork}
          onMouseDown={keepSelection}
          onClick={handleFork}>
          {t('agentPanel.selection.fork')}
        </Button>
      )}
    </div>,
    document.body,
  )
}
