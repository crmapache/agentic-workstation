import type { WorkspaceState } from '@shared/workspace'

import { openProjectKey } from '../bridge/inventory'
import { runMachineCommand } from '../bridge/machine-commands'
import { PanelCommands } from '../bridge/panel-commands'
import type { CommandScope, ArrivedMessages } from '../bridge/phone-commands'
import { takePrompt, answerQuestion, steerConversation } from '../bridge/phone-commands'
import { runScenarioCommand } from '../bridge/scenario-commands'
import { runSearchCommand } from '../bridge/search-commands'
import {
  openSession,
  answerHistory,
  historyMessage,
  answerHistoryPage,
} from '../bridge/session-commands'
import type { ShellBridge } from '../bridge/shell-bridge'
import type { ClaudeService } from '../../claude/claude-service'
import type { ScenarioService } from '../../claude/scenario/scenario-service'
import type { SearchDesk } from '../../claude/search/search-desk'
import { allows, PHONE_ACTIONS } from './commands'
import type { Delivery } from './delivery'
import type { RemoteLimits } from './limits'

type Payload = Record<string, unknown>

export type DoorHost = {
  claude: ClaudeService
  scenarios: ScenarioService
  /** Разослать сценарии проекта фактами - ответ на `scenarios` (sendList в ACC). */
  publishScenarios: (projectPath: string) => Promise<void>
  workspace: {
    getState: () => WorkspaceState
    openRecentProject: (rootPath: string) => Promise<WorkspaceState>
  }
  bridge: ShellBridge
  delivery: Delivery
  limits: RemoteLimits
  arrived: ArrivedMessages
  /** Поиск по разговорам проектов (main/claude/search) - тот же, что у окна. */
  search: SearchDesk
  /** Нажатие человека на телефоне - в статистику проекта (phoneActions). */
  onPhoneAction: (projectPath: string) => void
  /** Запечатанный ответ устройству вне конверта проекта (projectOpened). */
  reply: (deviceId: string, body: Payload) => void
  /** Где лежит проект с этим ключом: открытый (p-) или из недавних (r-); чужой ключ - null. */
  pathOf: (projectKey: string) => string | null
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

const MACHINE = /^(mcp|plugin|marketplace|account)[A-Z]/

const PANEL = new Set([
  'sideQuestion',
  'sideQuestionCancel',
  'setFastMode',
  'cancelCarryOn',
  'rewindPreview',
  'rewind',
])

const SEARCH = new Set(['search', 'searchAi', 'searchCancel'])

/**
 * Единственная дверь для просьб телефона (SessionCommands.handle в ACC): белый список,
 * потом частота, потом - публичные методы разговоров, те же, что у окна. Вид, о котором
 * никто не подумал, отказывается, а не исполняется.
 */
export class CommandDoor {
  private readonly panel = new PanelCommands()

  constructor(private readonly host: DoorHost) {}

  async command(deviceId: string, payload: Payload): Promise<void> {
    const projectKey = text(payload['pj'])
    const message = payload['b']
    const projectPath = this.host.pathOf(projectKey)

    if (typeof message !== 'object' || message === null) return

    const body = message as Payload
    const type = text(body['type'])

    if (!projectPath || !projectKey.startsWith('p-')) {
      return console.warn(
        '[remote] просьба про проект, который IDE не держит открытым, - отброшена',
      )
    }

    if (!allows(type))
      return console.warn('[remote] телефон попросил то, чего нельзя:', type.slice(0, 40))
    if (!this.host.limits.allow(deviceId, type))
      return console.warn('[remote] телефон спешит:', type)

    // Нажатие с телефона считается как нажатие телефона - сколько людей правда им пользуются.
    if (PHONE_ACTIONS.has(type)) this.host.onPhoneAction(projectPath)

    await this.run(this.scope(deviceId, projectKey, projectPath), type, body)
  }

  /** Устройство отпущено: его вопросы сбоку больше некому ждать. */
  forget(deviceId: string): void {
    this.panel.forget(deviceId)
  }

  /**
   * Открыть проект из недавних и, если названо, разговор в нём - одной просьбой: окно
   * поднимается секундами, а телефон с погасшим экраном вторую половину потерял бы.
   */
  async openProject(deviceId: string, payload: Payload): Promise<void> {
    const sessionId = text(payload['s'])
    const path = this.host.pathOf(text(payload['pj']))
    const answer = (fields: Payload) =>
      this.host.reply(deviceId, { k: 'projectOpened', s: sessionId, ...fields })

    if (!path || !this.host.limits.allow(deviceId, 'openProject')) {
      return answer({ ok: false, error: 'That project is no longer on this IDE’s list.' })
    }

    const isOpen = this.host.workspace
      .getState()
      .projects.some((project) => project.rootPath === path)

    if (!isOpen) await this.host.workspace.openRecentProject(path)

    const projectKey = openProjectKey(path)

    if (sessionId) {
      const launch = (payload['launch'] ?? {}) as Payload
      const resume = text(payload['c'])
      const opened = await openSession(this.scope(deviceId, projectKey, path), {
        ...launch,
        type: resume ? 'resumeSession' : 'newSession',
        sessionId,
        conversationId: resume,
      })

      if (!opened) return answer({ ok: false, error: 'The IDE could not open that conversation.' })
    }

    answer({ ok: true, pj: projectKey })
  }

  /** Прошлые разговоры закрытого проекта - с диска, ничего не открывая. */
  async recentHistory(deviceId: string, payload: Payload): Promise<void> {
    const projectKey = text(payload['pj'])
    const path = this.host.pathOf(projectKey)
    const entries = path ? await this.host.claude.listHistory(path) : []

    this.host.delivery.answer(deviceId, projectKey, historyMessage(entries))
  }

  private scope(deviceId: string, projectKey: string, projectPath: string): CommandScope {
    return {
      claude: this.host.claude,
      bridge: this.host.bridge,
      projectPath,
      deviceId,
      answer: (message) => this.host.delivery.answer(deviceId, projectKey, message),
    }
  }

  private async run(scope: CommandScope, type: string, body: Payload): Promise<void> {
    if (type === 'prompt' || type === 'queuePrompt')
      return takePrompt(scope, this.host.arrived, body)
    if (['permissionDecision', 'planDecision', 'askAnswer', 'askDismiss'].includes(type))
      return answerQuestion(scope, body)
    if (type === 'history') return answerHistory(scope)
    if (type === 'historyPage') return answerHistoryPage(scope, body)
    if (type === 'newSession' || type === 'resumeSession') {
      await openSession(scope, body)

      // Телефон мог подписаться на разговор раньше, чем тот родился: теперь есть что догнать.
      return this.host.delivery.born(text(body['sessionId']))
    }
    if (MACHINE.test(type)) return runMachineCommand(scope, body)
    if (PANEL.has(type)) return this.panel.run(scope, body)
    if (SEARCH.has(type)) return runSearchCommand(scope, this.host.search, body)
    if (type.startsWith('scenario')) {
      return runScenarioCommand(
        scope,
        this.host.scenarios,
        () => this.host.publishScenarios(scope.projectPath),
        body,
      )
    }

    const steering = [
      'stop',
      'kill',
      'stopTask',
      'unqueuePrompt',
      'reorderQueue',
      'setModel',
      'setEffort',
      'renameSession',
    ]

    if (steering.includes(type)) return steerConversation(scope, body)

    // Голос (voiceToken) у IDE не переносится (ADR 0009), ready - догонка идёт подпиской.
    console.warn('[remote] у IDE нет того, о чём просит телефон:', type)
  }
}
