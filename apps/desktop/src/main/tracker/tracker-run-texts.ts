import type { Scenario } from '@shared/scenarios'
import type { TrackerCard } from '@shared/tracker'
import { expandCardText, defaultInputValue } from '@shared/tracker-text'

import type { TrackerScenariosPort } from './tracker-runs'
import type { TrackerService } from './tracker-service'
import { TrackerTree } from './tracker-tree'
import { cardOf, isSameRound } from './tracker-view'

/** Карточка с логом текстом (ADR 0236): лог раскрывается в `{{card}}` и `{{comments}}`. */
type LoggedCard = TrackerCard & { log?: string }

/** Значения полей сценария из карточки: каждое объявленное поле, подстановки раскрыты. */
export const inputsOf = (scenario: Scenario, card: LoggedCard): Record<string, string> =>
  Object.fromEntries(
    scenario.inputs
      .filter((input) => input.name.trim())
      .map((input, index) => [
        input.name,
        expandCardText(card.scenario?.inputs[input.name] ?? defaultInputValue(index), card),
      ]),
  )

/**
 * Ответы ждущего элемента по нынешней карточке: те же поля, что ушли при отправке, с текстом
 * карточки сейчас. Поле, которого у сценария уже нет, остаётся прежним - набор ответов элемента
 * правка текста не меняет.
 */
const followedInputs = (sent: Record<string, string>, fresh: Record<string, string>) =>
  Object.fromEntries(Object.entries(sent).map(([name, value]) => [name, fresh[name] ?? value]))

/** Что из карточки раскрывается в ответы: тот же отпечаток - сверять нечего. */
const textPrint = (card: LoggedCard): string =>
  JSON.stringify([
    card.title,
    card.subtitle,
    card.description,
    card.subtasks,
    card.log ?? '',
    card.scenario?.inputs ?? null,
  ])

/**
 * Текст карточки доезжает до её ждущего прогона (ADR 0215). Карточке в очереди правят заголовок,
 * подзаголовок и описание и дописывают лог (ADR 0236) - элемент очереди берёт ответы сценария, раскрытые заново, а пометка -
 * новый заголовок. Начатый прогон уже взял карточку прежней, его не трогают. Сверка идёт после
 * каждой перемены книги (окно, ИИ, облако с другой машины, где о закрытии не знают); заходы не
 * накладываются, лишние сливаются в один.
 */
export class RunTexts {
  private pending = false
  private chain: Promise<void> = Promise.resolve()
  /** Отпечаток карточки, с которым элемент уже сверен: сценарий заново читается только по правке. */
  private readonly followed = new Map<string, string>()

  constructor(
    private readonly tracker: TrackerService,
    private readonly scenarios: TrackerScenariosPort,
  ) {
    tracker.book.onChange(() => void this.follow())
  }

  /** Сверить ждущие элементы с их карточками - заходом за текущим. */
  follow(): Promise<void> {
    if (this.pending) return this.chain

    this.pending = true
    this.chain = this.chain
      .then(() => {
        this.pending = false

        return this.followNow()
      })
      .catch((error: unknown) => {
        console.warn('[tracker] текст карточки не дошёл до очереди:', error)
      })

    return this.chain
  }

  private async followNow() {
    const { book } = this.tracker
    const tree = new TrackerTree(book.records())
    const local = this.tracker.local()
    const queues = this.scenarios.queues()
    const waiting = new Set<string>()

    for (const [cardId, link] of Object.entries(book.runs())) {
      const state = local.runState(link)
      const record = tree.alive(cardId, 'card')
      const queue = queues.find((one) => one.id === link.queueId)
      const item = queue?.items.find((one) => one.id === link.itemId)

      if (link.settled || (state !== 'waiting' && state !== 'refused')) continue
      if (!record || !queue || !item || !isSameRound(record, link)) continue

      const card = { ...cardOf(record, local, tree), log: this.tracker.logOf(cardId) }
      const print = textPrint(card)

      waiting.add(item.id)

      if (this.followed.get(item.id) === print) continue
      if (item.placeholder) {
        await this.scenarios.retext(queue.id, item.id, { title: card.title })
      } else {
        // Сценарий карточки поменяли на другой машине: это уже не тот прогон, текст ему не идёт.
        if (card.scenario?.scenarioId !== item.scenarioId || card.scenario.scope !== item.scope)
          continue

        const scenario = await this.scenarios.fetch(queue.projectPath, item.scenarioId, item.scope)

        if (!scenario) continue

        const inputs = followedInputs(item.inputs, inputsOf(scenario, card))

        await this.scenarios.retext(queue.id, item.id, { inputs })
      }

      this.followed.set(item.id, print)
    }

    for (const itemId of this.followed.keys()) {
      if (!waiting.has(itemId)) this.followed.delete(itemId)
    }
  }
}
