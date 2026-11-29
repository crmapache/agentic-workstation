import { useState } from 'react'
import {
  Code,
  Copy,
  Link,
  History,
  FileCode,
  TextSelect,
  TextCursorInput,
  MessageSquarePlus,
  MessageSquareShare,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { MenuSeparator } from '@agentic-workstation/ui/MenuSeparator'
import { Popover } from '@agentic-workstation/ui/Popover'
import { useAnchoredPopover } from '@agentic-workstation/ui/Popover.hooks'

import { sendFileToChat, sendTextToChat } from '../editor-chat'
import { shortcutLabel } from '../../../lib/keys'
import { isOutsidePath } from '../../../lib/path.utils'
import { useSelectionStore } from '../../../state/selection.store'
import styles from './PreviewContextMenu.module.scss'
import type { PreviewContextMenuProps } from './PreviewContextMenu.types'
import { editorPlace } from './PreviewContextMenu.utils'

/**
 * Меню правой кнопки в просмотре Markdown - чтобы не уходить в код ради чата: выделенное на
 * листе - в чат куском файла с его строками, файл целиком - чипом. Рядом - копия текста и
 * исходника под выделением, ссылки и блока кода, переход к этому месту в коде и локальная
 * история. Тем же меню, что у кода (EditorContextMenu), а не системным.
 */
export const PreviewContextMenu = ({
  owner,
  target,
  sheetRef,
  sourceLines,
  onClose,
}: PreviewContextMenuProps) => {
  const { t } = useTranslation()
  // Якорь стоит всегда: иначе панель открылась бы на рендер позже меню, и фокус не встал бы.
  const [anchor, setAnchor] = useState<HTMLSpanElement | null>(null)
  const { id, ref, onToggle } = useAnchoredPopover(target ? anchor : null, onClose)
  const selectFile = useSelectionStore((state) => state.selectFile)
  const openHistory = useSelectionStore((state) => state.openHistory)
  const selection = target?.selection ?? null
  const hasHistory = !isOutsidePath(owner.path)

  const handleSendSelection = () => {
    if (selection) sendTextToChat(owner, selection.lines, selection.text)
  }

  const handleSendFile = () => sendFileToChat(owner)

  const handleCopy = (text: string | null | undefined) => {
    if (text) void navigator.clipboard.writeText(text)
  }

  const handleCopyMarkdown = () => {
    if (!selection) return

    handleCopy(
      sourceLines()
        .slice(selection.lines.from - 1, selection.lines.to)
        .join('\n'),
    )
  }

  const handleSelectAll = () => {
    if (sheetRef.current) window.getSelection()?.selectAllChildren(sheetRef.current)
  }

  const handleShowInEditor = () => {
    if (target) selectFile(owner.projectId, owner.path, editorPlace(target))
  }

  const handleHistory = () => openHistory(owner.projectId, owner.path)

  return (
    <>
      <span
        ref={setAnchor}
        className={styles.anchor}
        // eslint-disable-next-line no-restricted-syntax -- точка нажатия известна только в рантайме
        style={target ? { left: target.at.x, top: target.at.y } : undefined}
      />
      <Popover id={id} ref={ref} onToggle={onToggle}>
        {target && (
          <Menu label={t('editor.contextMenu.previewLabel')} autoFocus>
            <MenuItem
              icon={MessageSquareShare}
              label={t('editor.contextMenu.sendToChat')}
              disabled={!selection}
              onSelect={handleSendSelection}
            />
            <MenuItem
              icon={MessageSquarePlus}
              label={t('editor.contextMenu.sendFileToChat')}
              onSelect={handleSendFile}
            />
            {(target.link || target.code) && <MenuSeparator />}
            {target.link && (
              <MenuItem
                icon={Link}
                label={t('editor.contextMenu.copyLink')}
                onSelect={() => handleCopy(target.link)}
              />
            )}
            {target.code && (
              <MenuItem
                icon={Code}
                label={t('editor.contextMenu.copyCode')}
                onSelect={() => handleCopy(target.code)}
              />
            )}
            <MenuSeparator />
            <MenuItem
              icon={Copy}
              label={t('editor.contextMenu.copy')}
              hint={shortcutLabel('⌘C')}
              disabled={!selection}
              onSelect={() => handleCopy(selection?.text)}
            />
            <MenuItem
              icon={FileCode}
              label={t('editor.contextMenu.copyMarkdown')}
              disabled={!selection}
              onSelect={handleCopyMarkdown}
            />
            <MenuItem
              icon={TextSelect}
              label={t('editor.contextMenu.selectAll')}
              onSelect={handleSelectAll}
            />
            <MenuSeparator />
            <MenuItem
              icon={TextCursorInput}
              label={t('editor.contextMenu.showInEditor')}
              onSelect={handleShowInEditor}
            />
            {hasHistory && (
              <MenuItem
                icon={History}
                label={t('editor.contextMenu.history')}
                onSelect={handleHistory}
              />
            )}
          </Menu>
        )}
      </Popover>
    </>
  )
}
