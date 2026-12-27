import type { ScenarioCode } from '@shared/scenarios'
import type { TaskCode } from '@shared/tasks'
import type { TrackerCode, TrackerSendCode } from '@shared/tracker'
import { TRACKER_LIMITS, TRACKER_REPEAT_MAX } from '@shared/tracker'
import { COMMENT_LIMITS } from '@shared/tracker-comments'
import { SUBTASK_LIMITS } from '@shared/tracker-subtasks'

import { MAX_FILE_BYTES } from '@agentic-workstation/cloud-protocol/api'

import { ArgumentError } from '../native-tools'

/** Отказы сценариев словами для модели: окно говорит их человеку своим текстом. */
const SCENARIO_WORDS: Record<ScenarioCode, string> = {
  scenarioGone: 'There is no such scenario on that shelf.',
  scenarioBroken: 'The scenario cannot run as it is: it has no cards or comes from a newer IDE.',
  scenarioMissingInput: 'A required input of the scenario has no answer.',
  scenarioNotWritten: 'The scenario file was not written.',
  scenarioNotDeleted: 'The scenario file was not deleted.',
  scenarioOnBothShelves: 'A scenario with this id is on both shelves.',
  scenarioNotMoved: 'The scenario was not moved.',
  orderNotWritten: 'The order of scenarios was not written.',
  schedulesNotWritten: 'The schedule file was not written.',
  scheduleGone: 'There is no such schedule in that project.',
  queueGone: 'There is no such queue in that project.',
  queueBusy: 'The queue is busy right now (a scenario runs or its worktree is being removed).',
  queueClosed: 'The queue is closed.',
  itemGone: 'There is no such item in the queue.',
  notARepo: 'The project is not a git repository: a worktree needs one.',
  noCommits: 'The repository has no commits yet: a worktree needs one.',
  worktreeFailed: 'The worktree could not be made or is gone.',
  worktreeDirty: 'The worktree has uncommitted changes.',
  providerMissing: 'That provider is not in the IDE.',
  chatOnly:
    'antigravity works only in its own chat, typed by the person: Google does not allow it to run unattended.',
  noClaude: 'Claude Code CLI is not found on this computer.',
  noCli: 'The CLI of that provider is not found on this computer.',
  runBusy: 'The run is busy.',
  runGone: 'There is no such run.',
  runNotResumable:
    'Only the last finished item of a queue, with nothing after it, can be continued.',
  runOver: 'The run is not going.',
  runForeign: 'The run belongs to the Amazing Claude Code plugin: it is read-only here.',
}

const TASK_WORDS: Record<TaskCode, string> = {
  chatOnly:
    'antigravity works only in its own chat, typed by the person: Google does not allow it to run unattended.',
  taskGone: 'There is no such task.',
  runGone: 'There is no such run.',
  runBusy: 'The run is busy: wait until it finishes.',
  moveBusy: 'A task moves to another project only while no run of it is going or asleep.',
  runIdle: 'The run is not going.',
  noName: 'The task needs a name.',
  noPrompt: 'The task needs a prompt.',
  badFolder: 'The folder is not a project the IDE knows.',
  badSchedule: 'A one-time run must be in the future.',
  badCheck: 'The check browser needs 1-10 http(s) addresses like https://teams.microsoft.com.',
  queueFull: 'A run of this task is going and 10 more already wait for it: try later.',
  notWritten: 'The task was not written to disk.',
  noTranscript: 'The conversation of the run is gone.',
  noClaude: 'Claude Code CLI is not found on this computer.',
  noCli: 'The CLI of the task provider is not found on this computer.',
  folderMissing: 'The project folder is gone.',
  startFailed: 'The run did not start.',
  crashed: 'The run crashed.',
  turnError: 'The turn ended with an error.',
  tooLong: 'The run went on too long.',
  ideClosed: 'The IDE was closed during the run.',
  overBudget: 'The goal is over its budget.',
  wakeLimit: 'The goal woke up too many times.',
  expired: 'The goal ran out of days.',
  gaveUp: 'The goal gave up.',
}

/** Отказы трекера (ADR 0101) словами для модели: что не так и как поправить вызов. */
const TRACKER_WORDS: Record<TrackerCode, string> = {
  notFound: 'There is no such item of that kind on this board: take the id from tracker_board.',
  wrongBoard: 'That id is on the board of another project.',
  badTitle: 'A title is required: one line, not empty.',
  badDue:
    'The due date is not a real date: YYYY-MM-DD, optionally with a time HH:MM (00:00-23:59).',
  notBoard:
    'A weekly list has no columns to make or move: its columns are days, and the due of a card is its place. Columns belong to a kanban list.',
  badTemplate: 'The template of a list is week or board.',
  badRepeat: `The repeat is wrong: unit is day, week, month or year, every is 1-${TRACKER_REPEAT_MAX}, weekdays are mon-sun, start is YYYY-MM-DD.`,
  badBlocker:
    'A card waits only for live cards of its own board - not for itself and not for a card that waits for it, directly or through others.',
  badObstacle: `Obstacles are a list of up to ${TRACKER_LIMITS.obstacles}, each with its text, not empty.`,
  blocked:
    'The card still waits: for cards that are not done yet (waits_for), for obstacles that have not happened yet (obstacles), or every subtask left waits for something. It can be marked done or in progress only after all of them are done. A queue takes it earlier only if every card it waits for is already waiting or running in that same queue: send it there with queue_id.',
  openSubtasks:
    'The card has subtasks that are not done, and a card closes only when all of them are. Do them or mark them done with tracker_subtasks if they are; one nobody needs any more - remove it there.',
  badSubtask: `A subtask needs its text, one line, not empty; a card takes up to ${SUBTASK_LIMITS.count} subtasks.`,
  notSubtask:
    'That card cannot become a subtask: a card does not go into itself, and a repeat or a scenario that has not run yet would be lost - remove them first (repeat: null, scenario: null).',
  badScenario:
    'The scenario binding is wrong: scenario_id is required, scope is project or user, inputs are texts.',
  tooLong: `Too long: a title, a subtitle or an obstacle takes up to ${TRACKER_LIMITS.title} characters, a description up to ${TRACKER_LIMITS.description}, a subtask up to ${SUBTASK_LIMITS.text}, what it waits for up to ${SUBTASK_LIMITS.waits}.`,
  archived: 'The list is archived: restore it first with tracker_restore_list.',
  notArchived: 'The list is not archived.',
  locked:
    'The card is locked: its scenario is queued or running for it (locked: run), or has done it (locked: done). Only title, subtitle, description, in_progress, done and its subtasks can change. A card done by its scenario opens again with done false or in_progress true (in the same call is fine); a queued one has to leave its queue first.',
  emptyComment: 'A comment needs text or at least one file.',
  badFile: `A file is not there or too big: give absolute paths of existing files, each up to ${MAX_FILE_BYTES / 1024 / 1024} MB, up to ${COMMENT_LIMITS.files} files a comment.`,
  notOpen:
    'Only an open comment can be resolved or have a check date, only a resolved one can be reopened, and a resolved comment has to be reopened before it turns back into a plain one. New open comments are not made: a step to wait for is a subtask (tracker_subtasks).',
}

/** Отказы отправки в очередь: трекера, сценариев и два своих - пусто и нет сценария. */
const SEND_WORDS: Record<TrackerSendCode, string> = {
  ...SCENARIO_WORDS,
  ...TRACKER_WORDS,
  nothingToSend:
    'Nothing to send: every card there is done, has no scenario, is already waiting or running in a queue, or waits for cards the queue will not do before it.',
  noScenario: 'The card has no scenario: bind one first (tracker_save_card scenario).',
  alreadyQueued: 'The card is already in a queue: wait for it or remove it from the queue first.',
}

/** Отказ сценариев - ошибкой, которую модель прочитает; null - всё прошло. */
export const checkScenario = (code: ScenarioCode | null): void => {
  if (code) throw new ArgumentError(SCENARIO_WORDS[code])
}

export const scenarioError = (code: ScenarioCode, detail?: string): ArgumentError =>
  new ArgumentError(detail ? `${SCENARIO_WORDS[code]} ${detail}` : SCENARIO_WORDS[code])

export const taskError = (code: TaskCode): ArgumentError => new ArgumentError(TASK_WORDS[code])

export const trackerError = (code: TrackerCode, where?: string): ArgumentError =>
  new ArgumentError(where ? `${where}: ${TRACKER_WORDS[code]}` : TRACKER_WORDS[code])

export const trackerSendError = (code: TrackerSendCode, where?: string): ArgumentError =>
  new ArgumentError(where ? `${where}: ${SEND_WORDS[code]}` : SEND_WORDS[code])
