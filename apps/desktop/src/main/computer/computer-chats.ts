import { basename } from 'node:path'

import type { BrowserWindow } from 'electron'

import type { ComputerWait } from '@shared/computer'
import { PROVIDER_IDS } from '@shared/providers'

import { broadcast } from '../ipc/broadcast'
import { raiseWindow } from '../window/raise-window'
import type { WorkspaceService } from '../workspace/workspace-service'
import type { PanelRegistry } from '../agents/panel/panel-registry'
import type { ComputerRuntime } from './computer-runtime'
import { returnToChat } from './return-to-chat'

/**
 * Computer Use и чаты панелей. Ключ вызова Computer у разговора панели - id его вкладки, у
 * процесса без вкладки (сценарий, задание) - свой, и тогда чата нет.
 *
 * - Stop в капсуле останавливает и ход разговора, который держал компьютер, - как Stop в чате
 *   (ADR 0060). Процесс без вкладки узнаёт об остановке отказом шага.
 * - Работа на компьютере кончилась, а человек его не трогал - IDE выходит вперёд с этим чатом
 *   (ADR 0130). Был он в другом приложении - впереди снова оно (ADR 0322, FrontReturn).
 * - Показ Walkthrough кончился - по любой причине - IDE выходит вперёд с его чатом (ADR 0135): в
 *   показе человек всё время двигает мышь, так что его ввод возврат не отменяет.
 * - Разговор ждёт человека, и тот нажал в капсуле «к чату» (ADR 0159) - IDE выходит вперёд с этим
 *   чатом и при выключенном возврате: это просьба человека, а не решение IDE.
 * - Чья работа на экране (ADR 0253) - имя проекта, как во вкладке, закрытого - по папке; разговор
 *   звонка - из его панели.
 */
export const wireComputerChats = (
  computer: ComputerRuntime,
  ide: {
    panels: PanelRegistry
    workspace: WorkspaceService
    getWindow: () => BrowserWindow | null
    /** Возврат включён в Settings → Chat - спрашивается в момент возврата. */
    isReturnOn: () => boolean
    /**
     * Идёт звонок с экраном в этом разговоре (ADR 0134, 0140): IDE не выходит вперёд - человек
     * говорит с ИИ голосом, а показываемое приложение должно остаться перед ним.
     */
    inCall: (key: string) => boolean
  },
): void => {
  const chatOf = (key: string) => {
    for (const provider of PROVIDER_IDS) {
      const panel = ide.panels.find(provider)
      const conversation = panel?.getState().conversations.find((one) => one.id === key)

      if (panel && conversation) return { provider, panel, conversation }
    }

    return null
  }

  // Возврат сам по себе спрашивает настройку человека; нажатая кнопка капсулы - уже его решение.
  const backToChat = (key: string, isWanted = ide.isReturnOn) => {
    void returnToChat(key, {
      isWanted,
      find: (id) => {
        const chat = chatOf(id)

        return chat && { provider: chat.provider, projectPath: chat.conversation.projectPath }
      },
      openProject: (path) => ide.workspace.openProject(path),
      activate: (provider, id) => ide.panels.find(provider)?.activateConversation(id),
      showPanel: (provider) => broadcast('computer:returned', { provider }),
      raise: () => raiseWindow(ide.getWindow()),
    }).catch((error: unknown) => console.warn('[computer] cannot return to the chat:', error))
  }

  computer.owners = {
    ofChat: (key) => {
      const chat = chatOf(key)

      return chat && { provider: chat.provider, projectPath: chat.conversation.projectPath }
    },
    project: (projectPath) => {
      const open = ide.workspace
        .getState()
        .projects.find((project) => project.rootPath === projectPath)

      return { name: open?.name ?? basename(projectPath), home: open?.home === true }
    },
  }
  computer.onStopped((key) => chatOf(key)?.panel.actions.interrupt(key))
  computer.screenAsked = () => broadcast('computer:asked', null)
  let waited: ComputerWait | null = null

  // Капсула меняется на каждом шаге - окну нужна только перемена ожидания.
  computer.onWait = (wait) => {
    if (wait === waited) return

    waited = wait
    broadcast('computer:waits', wait)
  }
  computer.front.ports = {
    isWanted: (key) => ide.isReturnOn() && !ide.inCall(key),
    raiseIde: () => raiseWindow(ide.getWindow()),
  }
  computer.finished = (key) => {
    if (!ide.inCall(key)) backToChat(key)
  }
  computer.openChat = (key) => backToChat(key, () => true)
  computer.walkthrough.backToChat = (key) => backToChat(key)
}
