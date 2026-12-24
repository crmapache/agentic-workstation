import type {
  InboxItem,
  InboxState,
  InboxAction,
  InboxOutcome,
  InboxActRequest,
  InboxProgressState,
} from '@shared/inbox'
import type { ProviderId } from '@shared/providers'
import type { TaskOutcome } from '@shared/tasks'

import { pressedNote, runPressNote } from '../tasks/task-briefing'
import type { TaskAnswer } from '../tasks/task-desk'
import type { TaskService } from '../tasks/task-service'
import { isCardReference, isArtifactReference } from './inbox-cards'
import type { InboxCards } from './inbox-cards'

/** Разговор панели, приславший уведомление: куда вернуть нажатие кнопки. */
export type ChatOrigin = { provider: ProviderId; conversationId: string; sessionId: string }

/** Куда уходят нажатия: прогоны и задания, разговоры панели, открыть файл или адрес. */
export type InboxRoutes = {
  tasks: Pick<TaskService, 'answer' | 'tell' | 'resume' | 'again' | 'openChat' | 'runNow'>
  sendToChat: (origin: ChatOrigin, projectPath: string, text: string) => Promise<boolean>
  openPath: (path: string) => Promise<boolean>
  openUrl: (url: string) => boolean
}

/** Что нажатию нужно от ленты уведомлений. */
export type PressHost = {
  item: (id: string) => InboxItem | undefined
  view: () => InboxState
  close: (id: string, outcome: string) => void
  /** Ответ не дошёл (вопрос уже снят): закрытое нажатием - «withdrawn». */
  withdrew: (id: string) => void
  markRead: (ids: readonly string[]) => InboxState
  dismiss: (ids: readonly string[]) => InboxOutcome
  progress: (id: string, state: InboxProgressState, runId: string) => void
  routes: () => InboxRoutes | null
  /** Карточки трекера (ADR 0243): встают, когда поднялся трекер. */
  cards: () => InboxCards | null
  calendarSync: () => (() => void) | null
  /** Вопрос, ответа которого ждёт сам вызов (хранилище, ADR 0168). */
  held: (id: string) => ((choice: string | null) => void) | undefined
}

const DECLINED = 'The person declined.'
const KEEP_PLANNING = 'The person did not approve the plan. Keep planning.'

/**
 * Нажатие кнопки уведомления: ответ туда, откуда уведомление пришло, и закрытие, если ответ дан.
 * Второе нажатие, пока первое ещё идёт (двойной клик, кнопка в углу и на виде, телефон), ничего
 * не делает: «продолжить» дважды подняло бы два процесса на один разговор.
 */
export class InboxPress {
  private readonly pressing = new Set<string>()

  constructor(private readonly host: PressHost) {}

  async act(request: InboxActRequest): Promise<InboxOutcome> {
    if (this.pressing.has(request.itemId)) return { ok: true, state: this.host.view() }

    this.pressing.add(request.itemId)

    try {
      return await this.press(request)
    } finally {
      this.pressing.delete(request.itemId)
    }
  }

  private ok(): InboxOutcome {
    return { ok: true, state: this.host.view() }
  }

  private async press({ itemId, actionId, text, answers }: InboxActRequest): Promise<InboxOutcome> {
    const { host } = this
    const item = host.item(itemId)
    const button = item?.actions.find((one) => one.id === actionId)
    const routes = host.routes()

    if (!item || item.doneAt !== 0) return { ok: false, code: 'itemGone' }

    const held = host.held(item.id)

    // Вопрос, ответа которого ждёт вызов (hold): закрыть и отдать ответ ему, а не прогону. Ему
    // маршруты не нужны - ответ уходит в главный процесс, а не в разговор.
    if (held && button && (button.kind === 'allow' || button.kind === 'deny')) {
      host.close(item.id, button.label || button.kind)
      held(button.kind === 'allow' ? button.value || 'allow' : null)

      return this.ok()
    }

    if (!button || !routes) return { ok: false, code: 'actionGone' }

    const runId = item.origin.kind === 'task' ? item.origin.runId : ''
    // Ответ на вопросы помнится словами ответа: «Hello», а не «Send answer».
    const label =
      button.kind === 'answer' && answers
        ? Object.values(answers).join('; ').slice(0, 120)
        : button.label || button.kind
    const done = (outcome: TaskOutcome): InboxOutcome => {
      if (!outcome.ok)
        return { ok: false, code: outcome.code === 'runBusy' ? 'runBusy' : 'runGone' }

      host.close(item.id, label)

      return this.ok()
    }
    // Ответ на вопрос прогона: уведомление закрывается нажатой кнопкой до ответа - прогон снимает
    // вопрос сразу, и закрытие «вопрос снят» иначе встало бы первым.
    const answer = (reply: TaskAnswer): InboxOutcome => {
      host.close(item.id, label)

      if (routes.tasks.answer(runId, item.requestId, reply)) return this.ok()

      host.withdrew(item.id)

      return { ok: false, code: 'runGone' }
    }

    switch (button.kind) {
      case 'dismiss':
        return host.dismiss([item.id])
      // Прогон, календарь и запись хранилища (ADR 0260) открывает окно или телефон само: здесь -
      // только «прочитано».
      case 'showRun':
      case 'showCalendar':
      case 'openVault':
        return { ok: true, state: host.markRead([item.id]) }
      case 'syncCalendar': {
        const sync = host.calendarSync()

        if (!sync) return { ok: false, code: 'actionGone' }

        sync()
        host.close(item.id, label)

        return this.ok()
      }
      case 'open':
        return this.open(item, button)
      case 'openChat':
        host.markRead([item.id])

        return (await routes.tasks.openChat(runId)).ok ? this.ok() : { ok: false, code: 'runGone' }
      case 'reply':
        return this.reply(item, button, text)
      case 'run':
        return this.run(item, button, text, label)
      case 'allow':
      case 'approve':
        return answer({ kind: 'allow' })
      case 'deny':
        return answer({ kind: 'deny', message: text.trim() || DECLINED })
      case 'revise':
        return answer({ kind: 'deny', message: text.trim() || KEEP_PLANNING })
      case 'answer':
        if (!answers || Object.keys(answers).length === 0) return { ok: false, code: 'failed' }

        return answer({ kind: 'answers', answers })
      case 'runAgain':
        return done(await routes.tasks.again(runId))
      case 'resume':
        return done(await routes.tasks.resume(runId))
    }
  }

  /** Открыть: карточку трекера окном карточки, адрес - браузером, путь - программой или Finder. */
  private async open(item: InboxItem, button: InboxAction): Promise<InboxOutcome> {
    const { host } = this
    const routes = host.routes()
    const target = button.value

    if (isCardReference(target)) {
      const cards = host.cards()
      const card = cards ? await cards.find(target, item.projectPath) : null

      host.markRead([item.id])

      if (!cards || !card) return { ok: false, code: 'cardGone' }

      await cards.reveal(card)

      return this.ok()
    }

    if (isArtifactReference(target)) {
      host.markRead([item.id])

      return (await host.cards()?.openArtifact(target))
        ? this.ok()
        : { ok: false, code: 'openFailed' }
    }

    const opened = /^https?:\/\//i.test(target)
      ? (routes?.openUrl(target) ?? false)
      : ((await routes?.openPath(target)) ?? false)

    host.markRead([item.id])

    return opened ? this.ok() : { ok: false, code: 'openFailed' }
  }

  /** Кнопка ответа от ИИ: слова в разговор, приславший уведомление (прогон или вкладку). */
  private async reply(item: InboxItem, button: InboxAction, text: string): Promise<InboxOutcome> {
    const routes = this.host.routes()
    const said = [button.value, text].filter((one) => one.trim()).join('\n')
    const note = pressedNote(item.title, button.label, said)
    const { origin } = item
    const sent =
      origin.kind === 'task'
        ? (await routes?.tasks.tell(origin.runId, note))?.ok === true
        : origin.kind === 'chat'
          ? ((await routes?.sendToChat(origin, item.projectPath, note)) ?? false)
          : false

    if (!sent) return { ok: false, code: origin.kind === 'chat' ? 'chatGone' : 'runGone' }

    this.host.close(item.id, button.label)

    return this.ok()
  }

  /**
   * Кнопка run (ADR 0243): действие, не зависящее от разговора, приславшего уведомление. Задание -
   * запуск со словами человека (их модель цитирует как его одобрение, ADR 0240); идёт прогон
   * задания - запуск встаёт в очередь сразу за ним, а не отказывает. Карточка - в новую очередь
   * её сценария. Ход запуска уведомление показывает само (`progress`).
   */
  private async run(
    item: InboxItem,
    button: InboxAction,
    text: string,
    label: string,
  ): Promise<InboxOutcome> {
    const { host } = this
    const target = button.run
    const routes = host.routes()

    if (!target || !routes) return { ok: false, code: 'actionGone' }

    if (target.kind === 'card') {
      const cards = host.cards()
      const sent = cards ? await cards.send(target.cardId, item.projectPath) : 'cardGone'

      if (sent !== true) return { ok: false, code: sent === 'cardGone' ? 'cardGone' : 'sendFailed' }

      host.progress(item.id, 'sent', '')
      host.close(item.id, label)

      return this.ok()
    }

    // Без слов (кнопка «проверить ещё раз» сбоя проверки) - как run_now: сначала проверка.
    const words =
      target.text.trim() || text.trim() ? runPressNote(item.title, label, target.text, text) : ''
    const started = await routes.tasks.runNow(target.taskId, {
      text: words,
      from: 'person',
      itemId: item.id,
    })

    if (!started.ok) {
      const code =
        started.code === 'taskGone' || started.code === 'queueFull' ? started.code : 'runBusy'

      return { ok: false, code }
    }

    host.close(item.id, label)

    return this.ok()
  }
}
