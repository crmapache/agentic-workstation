import type { GoalSummary, GoalSettings } from './goals'
import type { ProviderId } from './providers'

/**
 * Задания по расписанию (ADR 0069): текст для провайдера, папка проекта и ритм. IDE сама
 * поднимает разговор в свой срок, без человека за столом; вопросы и отчёты прогона уходят в
 * уведомления IDE (shared/inbox.ts). Задание - уровня IDE, а не открытой вкладки проекта.
 */

/**
 * Ритм задания: только вручную, один раз, с шагом (каждые N минут или часов в окнах времени по
 * дням недели, ADR 0219), каждый день, по дням недели, раз в месяц.
 */
export type TaskRepeat = 'manual' | 'once' | 'interval' | 'daily' | 'weekly' | 'monthly'

export const TASK_REPEATS: readonly TaskRepeat[] = [
  'manual',
  'once',
  'interval',
  'daily',
  'weekly',
  'monthly',
]

/**
 * Шаги interval в минутах: от пяти минут (такт часов - двадцать секунд, запас опоздания - пять
 * минут) до двенадцати часов (раз в сутки - это daily). Каждый делит сутки нацело: «весь день»
 * идёт ровной сеткой и через полночь.
 */
export const TASK_STEPS: readonly number[] = [
  5, 10, 15, 20, 30, 45, 60, 120, 180, 240, 360, 480, 720,
]

/** Шаг нового interval и бывшего «каждый час». */
export const DEFAULT_STEP = 60

/** Окон времени у interval не больше стольких: утро, обед, вечер и запас, а не расписание поминутно. */
export const WINDOWS_MAX = 6

/**
 * Окно времени interval: прогоны в from, from + шаг… и в to, если шаг на него попал (конец
 * включён: «с 9 до 18 каждые полчаса» - это и 18:00). Минуты от полуночи; to раньше from - окно
 * идёт через полночь и принадлежит дню, в который началось; to равно from - один прогон.
 */
export type TaskWindow = { from: number; to: number }

/** Последний день месяца: «31-е» в феврале - это 28-е или 29-е, а не март. */
export const LAST_MONTH_DAY = 31

/**
 * Когда задание идёт. Поля плоские: окно меняет ритм, не теряя остальное (вернулся на
 * «раз в неделю» - дни на месте). Время - местное время машины.
 */
export type TaskSchedule = {
  repeat: TaskRepeat
  /** Минуты от полуночи once, daily, weekly и monthly; interval время берёт из окон. */
  at: number
  /** Дни недели weekly и interval: 1 - понедельник, 7 - воскресенье; пусто - каждый день. */
  days: number[]
  /** День месяца monthly, 1-31; дней в месяце меньше - последний его день. */
  monthDay: number
  /** День разового запуска, YYYY-MM-DD. */
  date: string
  /** Шаг interval в минутах, один из TASK_STEPS. */
  every: number
  /** Окна времени interval; пусто - весь день от полуночи. */
  windows: TaskWindow[]
}

/**
 * Режим разрешений прогона. default - каждый вопрос разрешения уходит в уведомления и ждёт
 * человека; остальные - режимы провайдера, как у вкладки его панели: `auto` - только у Claude
 * Code, `readOnly` - у Codex и открытых моделей. Плана нет: задание без человека за столом.
 */
export type TaskMode = 'default' | 'acceptEdits' | 'readOnly' | 'auto' | 'bypassPermissions'

export const TASK_MODES: readonly TaskMode[] = [
  'default',
  'acceptEdits',
  'readOnly',
  'auto',
  'bypassPermissions',
]

/**
 * Вид задания: schedule - прогон на срок ритма, каждый своим разговором; goal - поручение «до
 * результата» (ADR 0080): одна жизнь, которая работает, засыпает до события и просыпается.
 */
export type TaskKind = 'schedule' | 'goal'

export const TASK_KINDS: readonly TaskKind[] = ['schedule', 'goal']

/** Таймаут проверки перед запуском, секунды: по умолчанию минута, не больше пяти (ADR 0241). */
export const CHECK_TIMEOUT_DEFAULT = 60
export const CHECK_TIMEOUT_MIN = 5
export const CHECK_TIMEOUT_MAX = 300

/** Разрешённых адресов браузера у проверки не больше стольких: это сторож пары сайтов. */
export const CHECK_ORIGINS_MAX = 10

/**
 * Чтение вкладок Chrome на время проверки (ADR 0241): профиль (имя или ключ; пусто - профиль
 * проекта или единственный) и адреса (origin `https://host`), куда проверке можно смотреть.
 */
export type TaskCheckBrowser = { profile: string; origins: string[] }

/**
 * Проверка перед плановым прогоном (ADR 0241): команда оболочки в папке проекта, которую IDE
 * выполняет без модели. Ничего не напечатала - прогона нет; напечатала - прогон с её выводом в
 * задании; упала - сбой проверки. Пустая команда - проверки нет.
 */
export type TaskCheck = {
  command: string
  timeoutSec: number
  browser: TaskCheckBrowser | null
}

export const NO_CHECK: TaskCheck = { command: '', timeoutSec: CHECK_TIMEOUT_DEFAULT, browser: null }

/** Место вывода проверки в тексте задания (ADR 0241); нет его - вывод идёт блоком в конце. */
export const CHECK_SLOT = '{{check}}'

/** Чем кончилась проверка: нового нет, есть работа, сбой. */
export type TaskCheckOutcome = 'quiet' | 'work' | 'failed'

/**
 * Последний итог проверки - его видят форма, список и list_tasks. failing - проверка в сбое
 * (уведомление о сбое показано): следующий удачный итог шлёт «снова работает» один раз.
 */
export type TaskCheckState = {
  at: number
  outcome: TaskCheckOutcome | null
  detail: string
  failing: boolean
  /**
   * Когда началась последняя удачная проверка (нового нет или работа): с этого момента следующая
   * спрашивает новое (`AW_CHECK_SINCE`). Сбой его не трогает - иначе после пяти минут без сети
   * скрипт решил бы, что это первый запуск, и выдал бы всё заново.
   */
  sinceAt: number
}

export const NO_CHECK_STATE: TaskCheckState = {
  at: 0,
  outcome: null,
  detail: '',
  failing: false,
  sinceAt: 0,
}

/**
 * Какие инструкции получает прогон (ADR 0242): full - как вкладка панели (CLAUDE.md всех
 * уровней, память, настройки, хуки, плагины и навыки); taskOnly - только текст задания и
 * коннекторы IDE; project - без глобального слоя человека, с CLAUDE.md, хуками и настройками
 * проекта.
 */
export type TaskInstructions = 'full' | 'project' | 'taskOnly'

export const TASK_INSTRUCTIONS: readonly TaskInstructions[] = ['full', 'project', 'taskOnly']

/**
 * Какие уровни инструкций провайдер умеет держать (ADR 0242, проверено на установленных CLI):
 * Claude Code - все три флагами и окружением, OpenCode - своими переменными и политикой скиллов.
 * Codex отделяет свой и проектный AGENTS.md только чужой папкой CODEX_HOME (рискует входом), у Kimi
 * нет ни флага, ни переменной - у них только полные.
 */
export const instructionLevelsOf = (provider: ProviderId): readonly TaskInstructions[] =>
  provider === 'claude' || provider === 'opencode' ? TASK_INSTRUCTIONS : ['full']

/**
 * Трата задания за местный день (ADR 0244): день YYYY-MM-DD, сумма законченных прогонов этого
 * дня и сказано ли уже о потолке. Новый день - счёт с нуля.
 */
export type TaskSpend = { day: string; usd: number; capped: boolean }

export const NO_SPEND: TaskSpend = { day: '', usd: 0, capped: false }

/** Потолок трат в день: от цента до тысячи долларов; 0 - без потолка. */
export const DAILY_BUDGET_MAX = 1000

export type Task = {
  id: string
  kind: TaskKind
  name: string
  /** Папка, в которой идёт разговор: её CLAUDE.md, хуки и коннекторы проекта. */
  projectPath: string
  prompt: string
  schedule: TaskSchedule
  /** Выключенное задание не идёт по расписанию; вручную - идёт. */
  enabled: boolean
  /**
   * Срок прошёл, пока IDE была закрыта или машина спала: запустить один раз, как только IDE
   * снова здесь. Без этого пропуск только отмечается.
   */
  catchUp: boolean
  /** Отчёт каждого законченного прогона - в уведомления. Сбой уходит туда всегда. */
  report: boolean
  provider: ProviderId
  /** Пусто - модель и усилие новой вкладки провайдера. */
  model: string
  effort: string
  permissionMode: TaskMode
  /** Пределы поручения; у задания по расписанию не читаются. */
  goal: GoalSettings
  /** Проверка перед плановым прогоном (ADR 0241); у поручения не читается. */
  check: TaskCheck
  /** Последний итог проверки; считает главный процесс. */
  checkState: TaskCheckState
  /** Какие инструкции получает прогон (ADR 0242). */
  instructions: TaskInstructions
  /** Потолок трат в местный день, доллары; 0 - без потолка (ADR 0244). */
  dailyBudgetUsd: number
  /** Трата за сегодня; считает главный процесс. */
  spend: TaskSpend
  createdAt: number
  updatedAt: number
  /** Ближайший срок (мс); 0 - нет (вручную, выключено, разовый прошёл, поручение). */
  nextAt: number
  /**
   * Срок, который человек велел пропустить (мс): часы дойдут до него и возьмут следующий, не
   * поднимая прогона. Действует, только пока равен nextAt: правка ритма или выключение его
   * снимают. 0 - пропуска нет.
   */
  skipAt: number
}

/** Задание из окна: новое (id null) или правка. Сроки считает главный процесс. */
export type TaskDraft = Omit<
  Task,
  'id' | 'createdAt' | 'updatedAt' | 'nextAt' | 'skipAt' | 'checkState' | 'spend'
> & {
  id: string | null
}

/**
 * Ритм, у которого есть «следующий» срок после ближайшего: его можно пропустить. Разовый
 * пропустить - то же, что выключить, вручную сроков нет вовсе.
 */
export const isRepeatingSchedule = (schedule: TaskSchedule): boolean =>
  schedule.repeat !== 'manual' && schedule.repeat !== 'once'

/** Ближайший срок задания пропускается по слову человека. */
export const isNextSkipped = (task: Pick<Task, 'nextAt' | 'skipAt'>): boolean =>
  task.skipAt > 0 && task.skipAt === task.nextAt

/**
 * Где прогон. running - модель работает; waiting - стоит на вопросе к человеку; sleeping -
 * поручение спит до события, процесса нет; skipped - срок пришёл, а прогона не было (прежний
 * ещё идёт, срок пропущен без наверстывания, человек велел его пропустить).
 */
export type TaskRunState =
  'running' | 'waiting' | 'sleeping' | 'done' | 'failed' | 'stopped' | 'skipped'

/** Что подняло прогон: срок, наверстывание пропущенного, человек, ответ на уведомление. */
export type TaskTrigger = 'schedule' | 'catchUp' | 'manual' | 'reply'

/** Почему прогон не дошёл до конца - кодом, текст у окна. */
export type TaskFailure =
  | 'noClaude'
  /** CLI провайдера задания (Codex, OpenCode) не найден. */
  | 'noCli'
  /** Провайдер работает только в своём чате (Antigravity, ADR 0094): задание без человека - нет. */
  | 'chatOnly'
  | 'folderMissing'
  | 'startFailed'
  | 'crashed'
  | 'turnError'
  | 'tooLong'
  | 'ideClosed'
  | 'overBudget'
  | 'wakeLimit'
  | 'expired'
  | 'gaveUp'

/**
 * Почему срок прошёл без прогона: прежний ещё шёл, машина спала, человек пропустил; проверка
 * не нашла нового или упала (ADR 0241); задание дошло до потолка трат за день (ADR 0244).
 */
export type TaskSkip = 'busy' | 'missed' | 'person' | 'quiet' | 'checkFailed' | 'budget'

export const TASK_SKIPS: readonly TaskSkip[] = [
  'busy',
  'missed',
  'person',
  'quiet',
  'checkFailed',
  'budget',
]

export type TaskRun = {
  id: string
  taskId: string
  /** Имя задания на момент прогона: удалённое задание оставляет историю с именем. */
  taskName: string
  /** Провайдер прогона: его разговор продолжается им же, даже если задание сменило провайдера. */
  provider: ProviderId
  projectPath: string
  /** Разговор CLI прогона; пусто - прогона не было (skipped). */
  sessionId: string
  trigger: TaskTrigger
  state: TaskRunState
  /** Срок расписания, к которому прогон; 0 - не по расписанию. */
  dueAt: number
  startedAt: number
  /** 0 - ещё идёт. */
  endedAt: number
  updatedAt: number
  /** Последние слова прогона - его отчёт. */
  report: string
  failure: TaskFailure | null
  skip: TaskSkip | null
  /** Подробность сбоя от CLI (последняя строка ошибки), по-английски. */
  detail: string
  costUsd: number
  /** Сколько вопросов прогона ждут человека сейчас. */
  asking: number
  /** Прогон сам прислал уведомление - отчёт о конце его не дублирует. */
  notified: boolean
  /**
   * Сколько одинаковых пропусков подряд свёрнуто в эту запись (ADR 0241): «нового нет» каждые
   * пять минут - одна строка с числом, startedAt - первый, endedAt - последний. У прогона - 1.
   */
  folded: number
}

/** Прогон в списке: отчёт - только началом, целиком - по tasks:run. */
export type TaskRunSummary = Omit<TaskRun, 'report'> & { preview: string }

export type TasksState = {
  tasks: Task[]
  /** Прогоны всех заданий, новые первыми. */
  runs: TaskRunSummary[]
  /** Жизни поручений, которые ещё не кончились, - сводкой. */
  goals: GoalSummary[]
  /** Задания, чья проверка идёт прямо сейчас (ADR 0241). */
  checking: string[]
  /** Сколько запусков ждёт конца идущего прогона, по заданиям (ADR 0243). */
  queued: Record<string, number>
}

/** Отказ главного процесса словом, на которое у окна есть текст. */
export type TaskCode =
  | 'taskGone'
  | 'runGone'
  | 'runBusy'
  /** Перенос в другой проект, пока прогон идёт или поручение спит (ADR 0081). */
  | 'moveBusy'
  | 'runIdle'
  | 'noName'
  | 'noPrompt'
  | 'badFolder'
  | 'badSchedule'
  /** Проверка перед запуском не годится: адрес браузера не http(s) или их слишком много. */
  | 'badCheck'
  /** Прогон задания идёт, а в его очереди уже столько запусков, сколько она держит (ADR 0243). */
  | 'queueFull'
  | 'notWritten'
  | 'noTranscript'
  | TaskFailure

export type TaskOutcome = { ok: true; state: TasksState } | { ok: false; code: TaskCode }

export type TaskSaved =
  { ok: true; state: TasksState; taskId: string } | { ok: false; code: TaskCode }

/**
 * Запуск задания: started - прогон поднят (runId); checking - сначала идёт проверка, прогон
 * будет, если она найдёт работу (ADR 0241); queued - прогон задания идёт, этот встанет сразу
 * после него (ADR 0243).
 */
export type TaskStartWay = 'started' | 'checking' | 'queued'

export type TaskStarted =
  { ok: true; state: TasksState; runId: string; way: TaskStartWay } | { ok: false; code: TaskCode }

/**
 * Прогон задания работает сам: идёт и ни о чём не спрашивает - знак работы проекта в окне и на
 * телефоне. Ждущий ответа - не работа: о нём говорят уведомления.
 */
export const isTaskRunWorking = (state: TaskRunState): boolean => state === 'running'

/** Прогон ещё идёт: работает или ждёт человека. */
export const isRunLive = (state: TaskRunState): boolean =>
  state === 'running' || state === 'waiting'

/** Прогон не кончился: идёт или поручение спит до события. */
export const isRunOpen = (state: TaskRunState): boolean => isRunLive(state) || state === 'sleeping'
