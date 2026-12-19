import type { Command } from '@agentic-workstation/remote-protocol/commands'

import type { BridgePorts } from './bridge-ports'
import type { Outcome } from './command-ledger'
import type { ConversationCommand } from './conversation-commands'
import { ConversationCommands } from './conversation-commands'
import type { Redact } from './fit'
import type { InboxCommand } from './inbox-commands'
import { InboxCommands } from './inbox-commands'
import { MachineCommands } from './machine-commands'
import type { ModeGate } from './mode-gate'
import type { PlanningCommand } from './planning-commands'
import { PlanningCommands } from './planning-commands'
import type { ProjectKeys } from './project-keys'
import type { ScenarioCommand } from './scenario-commands'
import { ScenarioCommands } from './scenario-commands'

const isConversation = (command: Command): command is ConversationCommand =>
  command.name.startsWith('conversation.')

const isScenario = (command: Command): command is ScenarioCommand =>
  command.name.startsWith('scenarios.')

const isPlanning = (command: Command): command is PlanningCommand =>
  command.name.startsWith('calendar.') || command.name.startsWith('tracker.')

const isInbox = (command: Command): command is InboxCommand => command.name.startsWith('inbox.')

/**
 * Команды телефона - публичными методами сервисов IDE, теми же, что зовёт окно: разговоры
 * (ClaudeService и панель), сценарии (ScenarioService), календарь и трекер (чтение, ADR 0232),
 * уведомления IDE (InboxService, ADR 0245) и машина (проекты, аккаунты, коннекторы).
 * Проект - по ключу из тех, что IDE назвала сама; разговор - только в открытом проекте; прогон
 * и очередь - по id, их проект находит IDE.
 */
export class CommandDesk {
  private readonly conversations: ConversationCommands
  private readonly scenarios: ScenarioCommands
  private readonly machine: MachineCommands
  private readonly planning: PlanningCommands
  private readonly inbox: InboxCommands

  constructor(ports: BridgePorts, keys: () => ProjectKeys, redact: () => Redact, modes: ModeGate) {
    this.conversations = new ConversationCommands(ports, keys, redact, modes)
    this.scenarios = new ScenarioCommands(ports, keys, redact)
    this.machine = new MachineCommands(ports, keys)
    this.planning = new PlanningCommands(ports, keys, redact)
    this.inbox = new InboxCommands(ports, keys, redact)
  }

  run(command: Command): Promise<Outcome> {
    if (isConversation(command)) return this.conversations.run(command)
    if (isScenario(command)) return this.scenarios.run(command)
    if (isPlanning(command)) return this.planning.run(command)
    if (isInbox(command)) return this.inbox.run(command)

    return this.machine.run(command)
  }
}
