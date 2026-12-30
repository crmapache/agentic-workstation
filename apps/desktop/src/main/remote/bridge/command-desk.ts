import type { Command } from '@agentic-workstation/remote-protocol/commands'

import type { BridgePorts } from './bridge-ports'
import type { Outcome } from './command-ledger'
import type { ConversationCommand } from './conversation-commands'
import { ConversationCommands } from './conversation-commands'
import type { Redact } from './fit'
import type { GitCommand } from './git-commands'
import { GitCommands } from './git-commands'
import type { InboxCommand } from './inbox-commands'
import { InboxCommands } from './inbox-commands'
import { MachineCommands } from './machine-commands'
import type { ModeGate } from './mode-gate'
import type { PlanningCommand } from './planning-commands'
import { PlanningCommands } from './planning-commands'
import { isPlanningEdit, PlanningEditCommands } from './planning-edit-commands'
import type { ProjectKeys } from './project-keys'
import type { RecordingCommand } from './recording-commands'
import { RecordingCommands } from './recording-commands'
import type { ScenarioCommand } from './scenario-commands'
import { ScenarioCommands } from './scenario-commands'
import type { TaskCommand } from './task-commands'
import { TaskCommands } from './task-commands'
import type { VaultCommand } from './vault-commands'
import { VaultCommands } from './vault-commands'

const isConversation = (command: Command): command is ConversationCommand =>
  command.name.startsWith('conversation.')

const isScenario = (command: Command): command is ScenarioCommand =>
  command.name.startsWith('scenarios.')

const isPlanning = (command: Command): command is PlanningCommand =>
  command.name.startsWith('calendar.') || command.name.startsWith('tracker.')

const isInbox = (command: Command): command is InboxCommand => command.name.startsWith('inbox.')

const isTask = (command: Command): command is TaskCommand => command.name.startsWith('tasks.')

const isVault = (command: Command): command is VaultCommand => command.name.startsWith('vault.')

const isRecording = (command: Command): command is RecordingCommand =>
  command.name.startsWith('recordings.')

const isGit = (command: Command): command is GitCommand => command.name.startsWith('git.')

/**
 * Команды телефона - публичными методами сервисов IDE, теми же, что зовёт окно: разговоры
 * (ClaudeService и панель), сценарии (ScenarioService), календарь и трекер (чтение, ADR 0232),
 * уведомления IDE (InboxService, ADR 0245), задания, хранилище и git (ADR 0259-0261), записи работы
 * ИИ (чтение, ADR 0311) и машина
 * (проекты, аккаунты, коннекторы, Computer Use).
 * Проект - по ключу из тех, что IDE назвала сама; разговор - только в открытом проекте; прогон
 * и очередь - по id, их проект находит IDE.
 */
export class CommandDesk {
  private readonly conversations: ConversationCommands
  private readonly scenarios: ScenarioCommands
  private readonly machine: MachineCommands
  private readonly planning: PlanningCommands
  private readonly inbox: InboxCommands
  private readonly planningEdits: PlanningEditCommands
  private readonly tasks: TaskCommands
  private readonly vault: VaultCommands
  private readonly git: GitCommands
  private readonly recordings: RecordingCommands

  constructor(ports: BridgePorts, keys: () => ProjectKeys, redact: () => Redact, modes: ModeGate) {
    this.conversations = new ConversationCommands(ports, keys, redact, modes)
    this.scenarios = new ScenarioCommands(ports, keys, redact)
    this.machine = new MachineCommands(ports, keys)
    this.planning = new PlanningCommands(ports, keys, redact)
    this.inbox = new InboxCommands(ports, keys, redact)
    this.planningEdits = new PlanningEditCommands(ports, keys, redact)
    this.tasks = new TaskCommands(ports, keys, redact)
    this.vault = new VaultCommands(ports, keys, redact)
    this.git = new GitCommands(ports, keys, redact)
    this.recordings = new RecordingCommands(ports, keys, redact)
  }

  run(command: Command): Promise<Outcome> {
    if (isConversation(command)) return this.conversations.run(command)
    if (isScenario(command)) return this.scenarios.run(command)
    // Правка трекера и календаря - раньше чтения: у них те же приставки (ADR 0259).
    if (isPlanningEdit(command)) return this.planningEdits.run(command)
    if (isPlanning(command)) return this.planning.run(command)
    if (isInbox(command)) return this.inbox.run(command)
    if (isTask(command)) return this.tasks.run(command)
    if (isVault(command)) return this.vault.run(command)
    if (isGit(command)) return this.git.run(command)
    if (isRecording(command)) return this.recordings.run(command)

    return this.machine.run(command)
  }
}
