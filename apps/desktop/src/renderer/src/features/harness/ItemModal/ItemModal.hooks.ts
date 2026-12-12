import type { HarnessItem } from '@shared/harness'
import type { Project } from '@shared/workspace'

import { useHarnessStore } from '../harness.store'
import { useChatHandoffStore } from '../../../state/chat-handoff.store'
import { PROVIDER_VIEW_OF } from '../../../state/layout.constants'
import { useLayoutStore } from '../../../state/layout.store'
import { useOpenFileAction } from '../../../state/open-file.context'
import { chatCommandOf } from './ItemModal.utils'

/**
 * Действия окна элемента: открыть его файл вкладкой редактора (файл вне проекта - тоже
 * вкладкой) и положить команду скилла чипом в поле чата его провайдера.
 */
export const useItemActions = (item: HarnessItem | null, project: Project | null) => {
  const openFile = useOpenFileAction()
  const close = useHarnessStore((store) => store.close)
  const command = item ? chatCommandOf(item) : null

  const handleOpen = () => {
    if (!item?.file || !openFile) return

    close()
    void openFile({ path: item.file, exact: true, ...(item.line && { line: item.line }) })
  }

  const handleChat = () => {
    if (!item || !command || !project) return

    close()
    useChatHandoffStore.getState().hand({
      projectId: project.id,
      chip: { kind: 'cmd', value: command },
      provider: item.provider,
    })
    useLayoutStore.getState().showProviderView(PROVIDER_VIEW_OF[item.provider])
  }

  return {
    canOpen: Boolean(item?.file && openFile),
    canChat: Boolean(command && project),
    handleOpen,
    handleChat,
  }
}
