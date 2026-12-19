import type { InboxCode, InboxActionKind } from '@shared/inbox'
import { isInboxOpen } from '@shared/inbox'

import type { Command, CommandArgs } from '@agentic-workstation/remote-protocol/commands'

import type { BridgePorts, InboxSources } from './bridge-ports'
import type { Outcome } from './command-ledger'
import type { Redact } from './fit'
import { fitInbox, inboxItemsWire } from './inbox-wire'
import { done, fail } from './outcomes'
import type { ProjectKeys } from './project-keys'
import { READ_BUDGET } from './reads-fit'

export type InboxCommand = Extract<Command, { name: `inbox.${string}` }>

/**
 * Кнопки, которые телефон нажимает в IDE (ADR 0245). Ответ прогону задания (allow, deny, план,
 * вопросы), открыть файл машины, показать прогон и прочее - за столом: у телефона нет ни формы
 * ответа на вопросы, ни места, куда открыть файл.
 */
const PHONE_BUTTONS: ReadonlySet<InboxActionKind> = new Set(['reply', 'run', 'dismiss'])

/** Отказ ленты - словом, на которое у телефона есть текст; прочее - общий сбой. */
const REFUSALS: Partial<Record<InboxCode, string>> = {
  itemGone: 'noticeGone',
  actionGone: 'buttonGone',
  chatGone: 'chatGone',
  runGone: 'runGone',
  runBusy: 'runBusy',
  taskGone: 'taskGone',
  cardGone: 'cardGone',
  sendFailed: 'cardNotSent',
  queueFull: 'queueFull',
}

/** Отказ IDE, у которой ленты ещё нет (задания не поднялись). */
const NOT_READY = 'inboxNotReady'

/**
 * Уведомления IDE с телефона (ADR 0245): лента и нажатия - теми же методами InboxService, что у
 * окна, со всеми его защитами (второе нажатие, пока идёт первое, ничего не делает). Уведомление -
 * только видное: запланированное до срока телефону не показано, и нажать его нечем.
 */
export class InboxCommands {
  constructor(
    private readonly ports: BridgePorts,
    private readonly keys: () => ProjectKeys,
    private readonly redact: () => Redact,
  ) {}

  async run(command: InboxCommand): Promise<Outcome> {
    const sources = this.ports.inbox?.sources

    if (!sources) return fail('refused', NOT_READY)

    switch (command.name) {
      case 'inbox.list':
        return done(
          fitInbox(await inboxItemsWire(sources, this.keys()), READ_BUDGET, this.redact()),
        )
      case 'inbox.act':
        return this.act(sources, command.args)
      case 'inbox.dismiss':
        if (!this.shown(sources, command.args.itemId)) return fail('refused', 'noticeGone')

        sources.dismiss([command.args.itemId])

        return done()
      case 'inbox.read':
        sources.markRead(command.args.itemIds)

        return done()
    }
  }

  private async act(sources: InboxSources, args: CommandArgs<'inbox.act'>): Promise<Outcome> {
    const item = this.shown(sources, args.itemId)
    const button = item?.actions.find((one) => one.id === args.actionId)

    if (!item) return fail('refused', 'noticeGone')
    if (!button) return fail('refused', 'buttonGone')
    if (!PHONE_BUTTONS.has(button.kind)) return fail('refused', 'atComputer')

    const outcome = await sources.act({
      itemId: item.id,
      actionId: button.id,
      text: args.text,
      answers: null,
    })

    if (outcome.ok) return done()

    const refusal = REFUSALS[outcome.code]

    return refusal ? fail('refused', refusal) : fail('failed', outcome.code)
  }

  /** Открытое и уже показанное уведомление; закрытое и запланированное - нет. */
  private shown(sources: InboxSources, itemId: string) {
    const item = sources.items().find((one) => one.id === itemId)

    return item && isInboxOpen(item) ? item : undefined
  }
}
