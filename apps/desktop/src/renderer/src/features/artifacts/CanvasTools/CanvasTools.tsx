import { useEffect } from 'react'
import { SquareDashedMousePointer } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { DropdownButton } from '@agentic-workstation/ui/DropdownButton'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import { CANVAS_WIDTHS } from '../artifacts.constants'
import { useToChat } from '../artifacts.hooks'
import { useCanvasStore } from '../canvas.store'
import styles from './CanvasTools.module.scss'
import type { CanvasToolsProps } from './CanvasTools.types'

/** Своё у холста в шапке (ADR 0315): какой ширины он открыт и «показать на элемент» - в чат. */
export const CanvasTools = ({ card, width, onWidth }: CanvasToolsProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const { canSend } = useToChat(card)
  const isPicking = useCanvasStore((state) => state.picking === card.id)
  const { startPicking, stopPicking } = useCanvasStore.getState()
  const chosen = CANVAS_WIDTHS.find(({ id }) => id === width)

  // Ушёл с холста, не выбрав, - рамка его не ждёт.
  useEffect(() => stopPicking, [stopPicking])

  // Пока мышь не дошла до холста, клавиши слышит окно, а не он.
  useEffect(() => {
    if (!isPicking) return
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') stopPicking()
    }

    window.addEventListener('keydown', handleKey)

    return () => window.removeEventListener('keydown', handleKey)
  }, [isPicking, stopPicking])

  return (
    <>
      <div className={styles.width}>
        <DropdownButton
          {...popover.triggerProps}
          label={t(chosen?.label ?? 'artifacts.canvas.widths.fit')}
          menuLabel={t('artifacts.canvas.width')}
        />
      </div>
      <Popover {...popover.popoverProps} width="content" placement="anchorEnd">
        {popover.isOpen && (
          <Menu label={t('artifacts.canvas.width')} autoFocus>
            {CANVAS_WIDTHS.map(({ id, label, pixels }) => (
              <MenuItem
                key={id}
                label={t(label)}
                hint={pixels || undefined}
                selection="single"
                checked={id === width}
                onSelect={() => onWidth(id)}
              />
            ))}
          </Menu>
        )}
      </Popover>
      <IconButton
        icon={SquareDashedMousePointer}
        label={t(isPicking ? 'artifacts.canvas.picking' : 'artifacts.canvas.pick')}
        active={isPicking}
        disabled={!canSend}
        onClick={() => (isPicking ? stopPicking() : startPicking(card.id))}
      />
    </>
  )
}
