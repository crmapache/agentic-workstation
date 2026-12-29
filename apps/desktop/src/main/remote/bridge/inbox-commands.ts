import type { QuestionAnswers } from '@shared/conversation'
import type { InboxCode, InboxItem } from '@shared/inbox'
import { isInboxOpen, isInboxScheduled } from '@shared/inbox'

import type { Command, CommandArgs } from '@agentic-workstation/remote-protocol/commands'

import { answersInIdeWords } from './asked-answers'
import type { BridgePorts, InboxSources } from './bridge-ports'
import type { Outcome } from './command-ledger'
import type { Redact } from './fit'
import { takesFromPhone } from './inbox-asks'
import { fitInbox, tidyWire, inboxItemsWire } from './inbox-wire'
import { done, fail } from './outcomes'
import type { ProjectKeys } from './project-keys'
import { READ_BUDGET } from './reads-fit'

export type InboxCommand = Extract<Command, { name: `inbox.${string}` }>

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
  badTime: 'badTime',
  noTitle: 'noTitle',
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
      case 'inbox.list': {
        const { items, scheduled } = await inboxItemsWire(sources, this.keys())

        return done(fitInbox(items, READ_BUDGET, this.redact(), scheduled, tidyWire(sources)))
      }
      case 'inbox.act':
        return this.act(sources, command.args)
      // Закрыть - и запланированное напоминание: так его отменяют, как крестиком окна (ADR 0259).
      case 'inbox.dismiss':
        if (!this.shown(sources, command.args.itemId, true)) return fail('refused', 'noticeGone')

        sources.dismiss([command.args.itemId])

        return done()
      // Оценка - и закрытому: его в ленте телефона видно так же. Ещё не показанному оценивать нечего.
      case 'inbox.rate':
        if (!sources.items().some((one) => one.id === command.args.itemId && one.arrivedAt > 0))
          return fail('refused', 'noticeGone')

        sources.rate(command.args.itemId, command.args.rating)

        return done()
      case 'inbox.read':
        sources.markRead(command.args.itemIds)

        return done()
      case 'inbox.remind': {
        const reminded = sources.remind(command.args)

        return reminded.ok ? done() : this.refused(reminded.code)
      }
      case 'inbox.clearDone':
        sources.clearDone()

        return done()
      case 'inbox.tidy':
        sources.tidy.start()

        return done()
      case 'inbox.dropTidy':
        sources.tidy.drop()

        return done()
      case 'inbox.undoTidy':
        sources.tidy.undo()

        return done()
      case 'inbox.putBack':
        if (!sources.items().some((one) => one.id === command.args.itemId && one.tidied))
          return fail('refused', 'noticeGone')

        sources.tidy.putBack(command.args.itemId)

        return done()
    }
  }

  private async act(sources: InboxSources, args: CommandArgs<'inbox.act'>): Promise<Outcome> {
    const item = this.shown(sources, args.itemId)
    const button = item?.actions.find((one) => one.id === args.actionId)

    if (!item) return fail('refused', 'noticeGone')
    if (!button) return fail('refused', 'buttonGone')
    if (!takesFromPhone(button.kind)) return fail('refused', 'atComputer')

    const answers = button.kind === 'answer' ? answersOf(item, args.answers, this.redact()) : null

    if (button.kind === 'answer' && !answers) return fail('badArgs')

    const outcome = await sources.act({
      itemId: item.id,
      actionId: button.id,
      text: args.text,
      answers,
    })

    return outcome.ok ? done() : this.refused(outcome.code)
  }

  private refused(code: InboxCode): Outcome {
    const refusal = REFUSALS[code]

    return refusal ? fail('refused', refusal) : fail('failed', code)
  }

  /**
   * Открытое и уже показанное уведомление; закрытое - нет, запланированное - только когда его
   * закрывают (later): нажимать у него нечего.
   */
  private shown(sources: InboxSources, itemId: string, later = false) {
    const item = sources.items().find((one) => one.id === itemId)

    return item && (isInboxOpen(item) || (later && isInboxScheduled(item))) ? item : undefined
  }
}

/**
 * Ответ на вопросы - только на те, что в уведомлении, и на каждый: ответ на часть вопросов прогон
 * принял бы как полный, а чужой ключ CLI не узнал бы. null - ответа нет или он не на эти вопросы.
 */
const answersOf = (
  { questions }: InboxItem,
  given: QuestionAnswers | undefined,
  redact: Redact,
): QuestionAnswers | null => {
  if (!given || questions.length === 0) return null

  const answers = answersInIdeWords(questions, given, redact)

  return questions.every(({ question }) => answers[question]?.trim()) ? answers : null
}
