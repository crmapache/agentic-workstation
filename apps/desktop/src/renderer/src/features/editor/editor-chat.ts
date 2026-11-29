import type { editor } from 'monaco-editor/editor/editor.api.js'

import type { DraftChip } from '@shared/message-draft'

import { useChatHandoffStore } from '../../state/chat-handoff.store'
import { useLayoutStore } from '../../state/layout.store'
import { snippetChip } from './editor-chat.utils'
import { selectionLines } from './CodeEditor/CodeEditor.utils'

/** Чей текст в редакторе: файл проекта. */
export type ChatOwner = { projectId: string; path: string }

/** Есть ли что отправить: непустое выделение. */
export const hasChatSelection = (instance: editor.ICodeEditor | null): boolean =>
  Boolean(instance?.getSelection() && !instance.getSelection()?.isEmpty())

/**
 * Чип - в поле открытого чата провайдера ИИ. Панель провайдера спрятана - показать: чип она
 * возьмёт, когда встанет на экран.
 */
const handToChat = (owner: ChatOwner, chip: DraftChip): void => {
  useChatHandoffStore.getState().hand({ projectId: owner.projectId, chip })

  const { provider, selectProviderView } = useLayoutStore.getState()

  if (!provider.isOpen) selectProviderView(provider.activeViewId)
}

/** «Send to Chat» в коде: выделенный кусок - чипом с его строками и ровно выделенным текстом. */
export const sendSelectionToChat = (instance: editor.ICodeEditor, owner: ChatOwner): void => {
  const model = instance.getModel()
  const range = instance.getSelection()

  if (!model || !range || range.isEmpty()) return

  handToChat(owner, snippetChip(owner.path, selectionLines(range), model.getValueInRange(range)))
}

/**
 * «Send to Chat» в просмотре Markdown: выделенный на листе текст - тем же чипом куска файла.
 * Строки - те, где этот текст лежит в исходнике (PreviewContextMenu.utils.ts).
 */
export const sendTextToChat = (
  owner: ChatOwner,
  lines: { from: number; to: number },
  text: string,
): void => handToChat(owner, snippetChip(owner.path, lines, text))

/** Файл целиком - чипом файла, как «@» в поле: модель прочтёт его сама. */
export const sendFileToChat = (owner: ChatOwner): void =>
  handToChat(owner, { kind: 'file', value: owner.path })
