import { setTimeout as delay } from 'node:timers/promises'

import type { CapsuleView } from '@shared/computer'

import type { Command, CommandArgs } from '@agentic-workstation/remote-protocol/commands'

import type { BridgePorts } from './bridge-ports'
import type { Outcome } from './command-ledger'
import { computerWire } from './desk-wire'
import { accountsWire, connectorsWire } from './machine-wire'
import { done, fail } from './outcomes'
import type { ProjectKeys } from './project-keys'

export type MachineCommand = Extract<
  Command,
  {
    name:
      `accounts.${string}` | `connectors.${string}` | `projects.${string}` | `computer.${string}`
  }
>

/**
 * Просьба об экране (ADR 0322) отвечается только «начать» и «не сейчас» и только пока стоит: ответ с
 * устаревшего экрана телефона разрешил бы уже другую работу.
 */
const fitsPermit = (
  view: CapsuleView,
  { action, seen }: CommandArgs<'computer.control'>,
): boolean => {
  const isAnswer = action === 'start' || action === 'notNow'

  return isAnswer === (view.permit != null) && isAnswer === (seen === 'asking')
}

/**
 * Сколько список аккаунтов ждёт свежих лимитов: сервер отвечает за секунды, а телефон не должен
 * ждать минуту, если CLI задумался, - тогда уходят последние известные цифры.
 */
export const USAGE_PATIENCE_MS = 8_000

/**
 * Машина целиком с телефона: открыть недавний проект, аккаунты провайдера и коннекторы IDE.
 * Действия - те же, что у каналов окна (workspace:openRecentProject, accounts:*,
 * connectors:refresh); ответ на перемену - новый список целиком, без второго запроса.
 */
export class MachineCommands {
  constructor(
    private readonly ports: BridgePorts,
    private readonly keys: () => ProjectKeys,
  ) {}

  async run(command: MachineCommand): Promise<Outcome> {
    const { accounts, connectors } = this.ports

    switch (command.name) {
      case 'projects.open':
        return this.openProject(command.args.projectKey)
      case 'accounts.list':
        return this.accounts(true)
      case 'accounts.use': {
        const account = this.account(command.args.accountId)

        if (!account) return fail('notFound')

        // Любой аккаунт, как в окне: вышедший тоже - телефон спросил «точно?» и предупредил, что
        // войти в него можно только за Mac (ADR 0041).
        await accounts.use(account.id)

        return this.accounts(false)
      }
      case 'accounts.rename':
        if (!this.account(command.args.accountId)) return fail('notFound')

        accounts.rename(command.args.accountId, command.args.alias)

        return this.accounts(false)
      case 'accounts.forget':
        if (!this.account(command.args.accountId)) return fail('notFound')

        await accounts.forget(command.args.accountId)

        return this.accounts(false)
      case 'accounts.logout':
        await accounts.logout()

        return this.accounts(false)
      case 'connectors.list':
        return done(connectorsWire(connectors.list()))
      case 'connectors.reconnect':
        if (!connectors.list().some((one) => one.id === command.args.connectorId)) {
          return fail('notFound')
        }

        await connectors.reconnect(command.args.connectorId)

        return done(connectorsWire(connectors.list()))
      case 'computer.control':
        return this.computer(command.args)
    }
  }

  /**
   * Кнопки капсулы Computer Use (ADR 0259) - теми же, что жмёт капсула на Mac. Экран свободен -
   * нажимать нечего; телефон видел паузу, а её уже сняли (или наоборот), - нажатие устарело, как у
   * прогона сценария. Стоп в звонке с экраном не бывает: трубку кладёт человек.
   */
  private computer({ action, seen }: CommandArgs<'computer.control'>): Outcome {
    const computer = this.ports.desk?.sources?.computer

    if (!computer) return fail('refused', 'notSupported')

    const view = computer.view()

    if (!view) return fail('refused', 'computerIdle')
    if ((view.state === 'paused') !== (seen === 'paused')) return fail('refused', 'computerMoved')
    if (!fitsPermit(view, { action, seen })) return fail('refused', 'computerMoved')
    if (action === 'stop' && view.call) return fail('refused', 'inCall')

    return done(computerWire(computer.control(action), computer.holding()))
  }

  /**
   * Недавний проект - вкладкой в окне IDE: только из тех, что IDE назвала недавними сама.
   * Уже открыт - ничего не делать.
   */
  private async openProject(projectKey: string): Promise<Outcome> {
    const keys = this.keys()
    const path = keys.pathOf(projectKey)

    if (!path) return fail('notFound')
    if (keys.isOpen(path)) return done()

    const { workspace } = this.ports
    const recent = workspace.getState().recentProjects.some((one) => one.rootPath === path)

    if (!recent) return fail('refused', 'notRecent')

    await workspace.openRecent(path)

    return done()
  }

  /**
   * Список аккаунтов; fresh - сначала, как экран аккаунтов окна при открытии, спросить каждое
   * хранилище, вошёл ли CLI, и освежить лимиты, но не дольше терпения. Без вопроса о входе
   * аккаунт, которого окно ещё не проверяло, приходил телефону «неизвестно каким».
   */
  private async accounts(fresh: boolean): Promise<Outcome> {
    const { accounts } = this.ports
    const state = () => accounts.state()

    if (fresh) {
      const signedIn = state()
        .accounts.filter((account) => account.signedIn !== false)
        .map((account) => account.id)

      const patience = new AbortController()

      await Promise.race([
        Promise.all([
          accounts.refreshStatus().catch((error: unknown) => {
            console.warn('[remote] вход аккаунтов не проверился:', error)
          }),
          accounts.refreshUsage(signedIn).catch((error: unknown) => {
            console.warn('[remote] лимиты аккаунтов не освежились:', error)
          }),
        ]),
        delay(USAGE_PATIENCE_MS, undefined, { signal: patience.signal }).catch(() => undefined),
      ])
      patience.abort()
    }

    return done(accountsWire(state(), accounts.modelLimits()))
  }

  private account(id: string) {
    return this.ports.accounts.state().accounts.find((one) => one.id === id)
  }
}
