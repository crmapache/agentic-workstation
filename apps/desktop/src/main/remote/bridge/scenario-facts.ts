import type { RunNote, RunStep, RunSummary, ScenarioRun } from '@shared/claude-scenario-runs'
import type { ScenariosView } from '@shared/claude-scenario-view'
import type { Scenario, ScenarioSchedule, ScenarioQueueState } from '@shared/claude-scenarios'

/**
 * Сценарии для телефона - сообщениями панели ACC (RemoteFeed в ACC): полки без прозы, прогон
 * обрезанным, ответы на вопросы - короткими. Кадр релея больше 256 КБ не режется, а
 * выбрасывается целиком, поэтому бюджет выбирается здесь, на источнике.
 */

const PHONE_RUNS = 40
const PHONE_SCHEDULES = 40
const PHONE_QUEUED = 40
const PHONE_ANSWERS = 8
const PHONE_ANSWER_CHARS = 120
const LINE_CHARS = 240
const NOTE_CHARS = 400
const NUDGE_CHARS = 160
const SLOT_CHARS = 160

/** Запись прогона для телефона не больше этого - иначе форма без слов. */
export const PHONE_RUN_BUDGET = 48 * 1024

/** Сценарий целиком для телефона не больше этого - иначе без тела, с пометкой tooBig. */
export const PHONE_SCENARIO_BUDGET = 48 * 1024

const cut = (text: string, words: boolean, max: number): string => (words ? text.slice(0, max) : '')

/** Ответы на вопросы сценария: свободный текст без потолка - режется везде, где едет. */
const answersCut = <T extends { inputs: Record<string, string> }>(holder: T): T => ({
  ...holder,
  inputs: Object.fromEntries(
    Object.entries(holder.inputs)
      .slice(0, PHONE_ANSWERS)
      .map(([name, value]) => [name, value.slice(0, PHONE_ANSWER_CHARS)]),
  ),
})

/** Сценарий без прозы: промпты, критерии и брифинг - страницы текста, которых список не рисует. */
export const scenarioWithoutProse = (scenario: Scenario) => ({
  ...scenario,
  head: { ...scenario.head, briefing: '' },
  stages: scenario.stages.map((stage) => ({
    ...stage,
    ...(stage.each && { each: { ...stage.each, description: '' } }),
    cards: stage.cards.map((card) => ({ ...card, prompt: '', dod: '', after: '' })),
  })),
  trimmed: true,
})

/** Полки, прошлые прогоны и часы проекта - факт `scenarios`. */
export const scenariosFact = (view: ScenariosView): string =>
  JSON.stringify({
    type: 'scenarios',
    scenarios: view.scenarios.map(scenarioWithoutProse),
    runs: view.runs.slice(0, PHONE_RUNS).map((run) => answersCut({ ...run, roadmap: [] })),
    schedules: view.schedules
      .slice(0, PHONE_SCHEDULES)
      .map((one: ScenarioSchedule) => answersCut(one)),
    schedulesUnread: view.schedulesUnread,
    canShare: view.canShare,
  })

/** Очередь - отдельным фактом: она двигается, когда прогон кончается, а не когда правят полку. */
export const queueFact = (queue: ScenarioQueueState, unread: boolean): string =>
  JSON.stringify({
    type: 'scenarioQueue',
    queue: { ...queue, waiting: queue.waiting.slice(0, PHONE_QUEUED).map(answersCut) },
    queueUnread: unread,
  })

/** Идущие прогоны сводками - лёгкий факт первого экрана (карточка проекта). */
export const liveFact = (runs: readonly RunSummary[]): string =>
  JSON.stringify({ type: 'scenarioLive', runs: runs.slice(0, PHONE_RUNS).map(answersCut) })

/** Шаг для телефона: живые слова не едут вовсе - они меняют кадр четыре раза в секунду. */
const stepBody = (step: RunStep, words: boolean): RunStep => ({
  ...step,
  said: '',
  handoff: '',
  prompt: cut(step.prompt, words, LINE_CHARS),
  summary: cut(step.summary, words, LINE_CHARS),
  verdictReason: cut(step.verdictReason, words, LINE_CHARS),
  error: cut(step.error, words, LINE_CHARS),
  nudges: step.nudges.map((nudge) => cut(nudge, words, NUDGE_CHARS)),
  slots: Object.fromEntries(
    Object.entries(step.slots).map(([name, value]) => [name, cut(value, words, SLOT_CHARS)]),
  ),
  item: step.item
    ? {
        ...step.item,
        value: cut(step.item.value, words, SLOT_CHARS),
        again: cut(step.item.again, words, LINE_CHARS),
      }
    : step.item,
})

/** Заметка без чипов поля: вставленный лог - это всё её тело. */
const noteBody = (note: RunNote, words: boolean): RunNote => {
  const { tokens: _tokens, ...rest } = note

  return {
    ...rest,
    text: cut(note.text, words, NOTE_CHARS),
    relayed: cut(note.relayed, words, NOTE_CHARS),
  }
}

const runBody = (run: ScenarioRun, words: boolean) => ({
  ...answersCut(run),
  snapshot: scenarioWithoutProse(run.snapshot),
  steps: run.steps.map((step) => stepBody(step, words)),
  notes: run.notes.map((note) => noteBody(note, words)),
})

/** Запись прогона для телефона; не влезла даже так - форма без слов. */
export const runFact = (run: ScenarioRun): string => {
  const trimmed = JSON.stringify({ type: 'scenarioRun', run: runBody(run, true) })

  return trimmed.length <= PHONE_RUN_BUDGET
    ? trimmed
    : JSON.stringify({ type: 'scenarioRun', run: runBody(run, false) })
}

/**
 * Сценарий целиком (редактор на телефоне, черновик модели). Резать нельзя: что редактору
 * показали, то он и сохранит. Не влез - без тела, с пометкой tooBig.
 */
export const wholeScenario = (
  message: Record<string, unknown>,
  scenario: Scenario | null,
): string => {
  const whole = JSON.stringify({ ...message, ...(scenario && { scenario }) })

  return whole.length <= PHONE_SCENARIO_BUDGET
    ? whole
    : JSON.stringify({ ...message, tooBig: true })
}
