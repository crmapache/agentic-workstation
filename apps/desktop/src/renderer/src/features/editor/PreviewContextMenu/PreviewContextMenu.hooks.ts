import { useRef, useState } from 'react'
import type { MouseEvent } from 'react'

import { openWhenReleased } from '@agentic-workstation/ui/Popover.utils'

import { documents } from '../documents'
import type { PreviewMenuTarget } from './PreviewContextMenu.types'
import { previewTarget } from './PreviewContextMenu.utils'

/** Строки исходника открытого файла - из модели редактора, той же, что рисует лист. */
const sourceLinesOf = (projectId: string, path: string): string[] =>
  documents.find(projectId, path)?.model?.getLinesContent() ?? []

/**
 * Меню правой кнопки на листе просмотра: что под мышью снимается в момент нажатия, меню
 * открывается, когда кнопку отпустят (на macOS contextmenu приходит при нажатии). Системное
 * меню Electron (одно «Copy») больше не всплывает. frameRef - просмотр целиком: от его угла
 * считается точка меню; sheetRef - лист с метками строк.
 */
export const usePreviewContextMenu = (projectId: string, path: string) => {
  const [target, setTarget] = useState<PreviewMenuTarget | null>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const sheetRef = useRef<HTMLElement>(null)

  const handleContextMenu = (event: MouseEvent<HTMLElement>) => {
    const frame = frameRef.current
    const sheet = sheetRef.current

    if (!frame || !sheet) return

    event.preventDefault()

    const snapshot = previewTarget(event, frame, sheet, sourceLinesOf(projectId, path))

    openWhenReleased(event, () => setTarget(snapshot))
  }

  const close = () => setTarget(null)

  const sourceLines = () => sourceLinesOf(projectId, path)

  return { target, frameRef, sheetRef, handleContextMenu, close, sourceLines }
}
