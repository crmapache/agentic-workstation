import type { ImageMediaType, ImageAttachment } from '@shared/claude'
import { IMAGE_MEDIA_TYPES } from '@shared/claude'
import type { ScenarioQueueAction } from '@shared/claude-scenario-view'
import type { ScenarioOutcome } from '@shared/claude-scenarios'

import { PAGE_MESSAGES } from '../../claude/history/history.constants'
import { readTranscriptLines } from '../../claude/history/transcript-files'
import { lastPage, pageAnchor, pageBefore } from '../../claude/history/transcript-pages'
import { findTranscript } from '../../claude/history/transcript-paths'
import type { ScenarioService } from '../../claude/scenario/scenario-service'
import type { CommandScope } from './phone-commands'
import { runFact, wholeScenario } from './scenario-facts'
import { parsedLines } from './transcript-replay'

type Payload = Record<string, unknown>

const text = (value: unknown): string => (typeof value === 'string' ? value.slice(0, 20_000) : '')

/** id с телефона встаёт в путь файла: только буквы, цифры, дефис. */
const id = (value: unknown): string => {
  const raw = text(value)

  return /^[A-Za-z0-9_-]{1,64}$/.test(raw) ? raw : ''
}

const answers = (value: unknown): Record<string, string> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value as Payload).flatMap(([name, answer]) =>
          typeof answer === 'string' ? [[name.slice(0, 100), answer.slice(0, 20_000)]] : [],
        ),
      )
    : {}

const imagesOf = (value: unknown): ImageAttachment[] =>
  Array.isArray(value)
    ? value.slice(0, 20).flatMap((image: unknown) => {
        const { mediaType, data } = (image ?? {}) as { mediaType?: unknown; data?: unknown }
        const known = IMAGE_MEDIA_TYPES.includes(mediaType as ImageMediaType)

        return known && typeof data === 'string'
          ? [{ mediaType: mediaType as ImageMediaType, data }]
          : []
      })
    : []

/** Отказ словом, на которое у телефона есть текст (scenarioOutcome в ACC). */
const outcomeMessage = (outcome: ScenarioOutcome): string | null =>
  outcome.ok ? null : JSON.stringify({ type: 'scenarioOutcome', ok: false, code: outcome.code })

/**
 * Страница лога шага телефону - сырыми строками транскрипта, концом вперёд: телефон собирает
 * ленту тем же редьюсером, что у разговора. Бюджет - на источнике, страница не режется после.
 */
const logPage = async (projectPath: string, conversationId: string, before: string) => {
  const file = await findTranscript(projectPath, conversationId)

  if (!file) return null

  const lines = await readTranscriptLines(file)
  const page =
    (before ? pageBefore(lines, before, PAGE_MESSAGES) : null) ??
    lastPage(lines, PAGE_MESSAGES, true)

  return {
    events: parsedLines(page.lines),
    cursor: page.hasEarlier ? pageAnchor(page.lines) : null,
  }
}

const queueAction = (type: string, payload: Payload): ScenarioQueueAction | null => {
  const entryId = id(payload['entryId'])

  switch (type) {
    case 'scenarioQueueRemove':
      return { kind: 'remove', entryId }
    case 'scenarioQueueMove':
      return {
        kind: 'move',
        entryId,
        by: typeof payload['by'] === 'number' ? Math.round(payload['by']) : 0,
      }
    case 'scenarioQueueMode':
      return { kind: 'mode', entryId, afterSuccess: payload['afterSuccess'] !== false }
    case 'scenarioQueueGoOn':
      return { kind: 'goOn' }
    case 'scenarioQueueClear':
      return { kind: 'clear' }
    default:
      return null
  }
}

/**
 * Сценарии с телефона - весь раздел, как в ACC (RemoteCommands): смотреть, править, запускать,
 * ставить в очередь и на час, отвечать главному потоку. `prompt` даёт тому же человеку шелл
 * через агента с первого дня - строчка JSON под `.claude/` дверь не шире. Запуск с телефона
 * вкладку на столе не открывает: человек не за столом.
 */
export const runScenarioCommand = async (
  scope: CommandScope,
  scenarios: ScenarioService,
  publish: () => Promise<void>,
  payload: Payload,
): Promise<void> => {
  const path = scope.projectPath
  const type = text(payload['type'])
  const say = (outcome: ScenarioOutcome) => {
    const message = outcomeMessage(outcome)

    if (message) scope.answer(message)
  }
  const runId = id(payload['runId'])
  const action = queueAction(type, payload)

  if (action) return say(await scenarios.queue(path, action))

  switch (type) {
    case 'scenarios':
      return publish()
    case 'scenarioFetch': {
      const scenario = await scenarios.fetch(path, id(payload['id']), text(payload['scope']))

      return scope.answer(
        wholeScenario(
          { type: 'scenarioFetched', id: payload['id'], scope: payload['scope'] },
          scenario,
        ),
      )
    }
    case 'scenarioSave': {
      const saved = await scenarios.save(path, payload['scenario'], text(payload['scope']))

      if (saved.ok) return scope.answer(wholeScenario({ type: 'scenarioSaved' }, saved.scenario))

      return say(saved)
    }
    case 'scenarioDelete':
      return say(await scenarios.delete(path, id(payload['id']), text(payload['scope'])))
    case 'scenarioDuplicate':
      return say(await scenarios.duplicate(path, id(payload['id']), text(payload['scope'])))
    case 'scenarioPlace':
      return say(
        await scenarios.place(
          path,
          id(payload['id']),
          text(payload['from']),
          text(payload['to']),
          id(payload['before']),
        ),
      )
    case 'scenarioDraft': {
      const draftId = id(payload['id'])
      const shelf = (await scenarios.list(path)).canShare ? 'project' : 'user'
      const drafted = await scenarios.draft(path, draftId, text(payload['description']), shelf)

      if (drafted.ok === false && drafted.cancelled) return

      return scope.answer(
        wholeScenario(
          { type: 'scenarioDrafted', id: draftId, ...(!drafted.ok && { error: drafted.error }) },
          drafted.ok ? drafted.scenario : null,
        ),
      )
    }
    case 'scenarioDraftCancel':
      return scenarios.author.cancel(id(payload['id']))
    case 'scenarioRun': {
      const started = await scenarios.start(
        path,
        id(payload['id']),
        text(payload['scope']),
        answers(payload['inputs']),
        false,
      )

      return started.ok
        ? scope.answer(JSON.stringify({ type: 'scenarioStarted', runId: started.runId }))
        : say(started)
    }
    case 'scenarioQueue':
      return say(
        await scenarios.enqueue(
          path,
          id(payload['id']),
          text(payload['scope']),
          answers(payload['inputs']),
          payload['afterSuccess'] !== false,
        ),
      )
    case 'scenarioSchedule':
      return say(
        await scenarios.schedule(path, {
          scenarioId: id(payload['scenarioId']),
          scope: text(payload['scope']),
          scheduleId: id(payload['scheduleId']),
          at: typeof payload['at'] === 'number' ? payload['at'] : 0,
          repeat: text(payload['repeat']),
          weekday: typeof payload['weekday'] === 'number' ? payload['weekday'] : 1,
          inputs: answers(payload['inputs']),
        }),
      )
    case 'scenarioUnschedule':
      return say(await scenarios.unschedule(path, id(payload['scheduleId'])))
    case 'scenarioPause':
      return scenarios.control(path, runId, 'pause')
    case 'scenarioResume':
      return scenarios.control(path, runId, 'resume')
    case 'scenarioStop':
      return scenarios.control(path, runId, 'stop')
    case 'scenarioContinue':
      return say(await scenarios.carryOn(path, runId))
    case 'scenarioAnswer':
      return scenarios.answer(path, runId, payload['allow'] !== false, text(payload['text']))
    case 'scenarioTell':
      return say(
        scenarios.tell(
          path,
          runId,
          text(payload['text']),
          imagesOf(payload['images']),
          payload['tokens'],
        ),
      )
    case 'scenarioOpen': {
      const run = await scenarios.run(path, runId)

      return run ? scope.answer(runFact(run)) : say({ ok: false, code: 'runGone' })
    }
    case 'scenarioRunDelete':
      return say(await scenarios.deleteRun(path, runId))
    case 'scenarioRunStar':
      return say(await scenarios.starRun(path, runId, payload['starred'] === true))
    case 'scenarioLog': {
      const key = text(payload['key'])
      const before = text(payload['before'])
      const run = await scenarios.run(path, runId)
      const step = run?.steps.find((one) => one.key === key)
      const page = step?.conversationId ? await logPage(path, step.conversationId, before) : null

      return scope.answer(
        JSON.stringify({
          type: 'scenarioLog',
          runId,
          key,
          found: (page?.events.length ?? 0) > 0,
          ...(page?.cursor && { cursor: page.cursor }),
          ...(before && { before }),
          events: page?.events ?? [],
        }),
      )
    }
  }
}
