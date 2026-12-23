import { lazy } from 'react'
import {
  Bell,
  Plug,
  Layers,
  Shapes,
  FileCode,
  KeyRound,
  Workflow,
  ChartColumn,
  CalendarDays,
  SquareKanban,
  CalendarClock,
} from 'lucide-react'

import { MAIN_VIEW_IDS } from '../../state/layout.constants'
import type { MainViewId } from '../../state/layout.types'
import type { ViewDescriptor } from './views.types'

/**
 * Виды середины окна (зона 6) в порядке иконок полосы слева от неё. Файл - то, что
 * открыли из левой панели; трекер задач (ADR 0101), артефакты (ADR 0278), сценарии, задания по расписанию, статистика, коннекторы (ADR 0029) и
 * уведомления (ADR 0069), хранилище секретов (ADR 0168), харнесс провайдеров (ADR 0185) - возможности всей IDE, а не одного провайдера LLM. Новый вид: id в MAIN_VIEW_IDS (порядок полосы, из
 * него тип), компонент в своей фиче, строка в этой таблице - без неё не соберётся. Задания, коннекторы, харнесс, уведомления и хранилище открывают реже - их
 * кнопки прижаты к низу полосы: задания - первыми в нижней группе, хранилище - сразу под
 * колокольчиком уведомлений.
 */
const MAIN_VIEW_PARTS: Record<MainViewId, Omit<ViewDescriptor<MainViewId>, 'id'>> = {
  file: {
    icon: FileCode,
    labelKey: 'mainViews.file',
    Component: lazy(() =>
      import('../../features/editor/EditorArea/EditorArea').then((module) => ({
        default: module.EditorArea,
      })),
    ),
  },
  tracker: {
    icon: SquareKanban,
    labelKey: 'mainViews.tracker',
    keywords: ['todo', 'task', 'tasks', 'board', 'kanban', 'cards', 'backlog'],
    Component: lazy(() =>
      import('../../features/tracker/TrackerView/TrackerView').then((module) => ({
        default: module.TrackerView,
      })),
    ),
  },
  artifacts: {
    icon: Shapes,
    labelKey: 'mainViews.artifacts',
    keywords: ['pages', 'reports', 'documents', 'share', 'publish', 'link', 'comments'],
    Component: lazy(() =>
      import('../../features/artifacts/ArtifactsView/ArtifactsView').then((module) => ({
        default: module.ArtifactsView,
      })),
    ),
  },
  scenarios: {
    icon: Workflow,
    labelKey: 'mainViews.scenarios',
    Component: lazy(() =>
      import('../../features/scenarios/ScenariosView/ScenariosView').then((module) => ({
        default: module.ScenariosView,
      })),
    ),
  },
  calendar: {
    icon: CalendarDays,
    labelKey: 'mainViews.calendar',
    keywords: [
      'calls',
      'meetings',
      'events',
      'schedule',
      'overlaps',
      'outlook',
      'google calendar',
      'time zones',
      'timezone',
      'world clock',
    ],
    Component: lazy(() =>
      import('../../features/calendar/CalendarView/CalendarView').then((module) => ({
        default: module.CalendarView,
      })),
    ),
  },
  statistics: {
    icon: ChartColumn,
    labelKey: 'mainViews.statistics',
    Component: lazy(() =>
      import('../../features/statistics/StatisticsView/StatisticsView').then((module) => ({
        default: module.StatisticsView,
      })),
    ),
  },
  tasks: {
    group: 'bottom',
    icon: CalendarClock,
    labelKey: 'mainViews.tasks',
    keywords: ['schedule', 'scheduled', 'cron', 'routine', 'recurring', 'timer'],
    Component: lazy(() =>
      import('../../features/tasks/TasksView/TasksView').then((module) => ({
        default: module.TasksView,
      })),
    ),
  },
  connectors: {
    group: 'bottom',
    icon: Plug,
    labelKey: 'mainViews.connectors',
    keywords: ['integrations', 'mcp', 'gmail', 'mail', 'notion', 'slack', 'calendar'],
    Component: lazy(() =>
      import('../../features/connectors/ConnectorsView/ConnectorsView').then((module) => ({
        default: module.ConnectorsView,
      })),
    ),
  },
  harness: {
    group: 'bottom',
    icon: Layers,
    labelKey: 'mainViews.harness',
    keywords: [
      'skills',
      'hooks',
      'rules',
      'agents',
      'subagents',
      'commands',
      'instructions',
      'claude.md',
      'agents.md',
      'mcp',
      'plugins',
      'memory',
    ],
    Component: lazy(() =>
      import('../../features/harness/HarnessView/HarnessView').then((module) => ({
        default: module.HarnessView,
      })),
    ),
  },
  inbox: {
    group: 'bottom',
    icon: Bell,
    labelKey: 'mainViews.inbox',
    keywords: ['inbox', 'reminders', 'remind', 'alerts', 'questions'],
    Component: lazy(() =>
      import('../../features/inbox/InboxView/InboxView').then((module) => ({
        default: module.InboxView,
      })),
    ),
  },
  vault: {
    group: 'bottom',
    icon: KeyRound,
    labelKey: 'mainViews.vault',
    keywords: [
      'passwords',
      'secrets',
      'logins',
      'credentials',
      'keys',
      'api keys',
      '2fa',
      'otp',
      'env',
    ],
    Component: lazy(() =>
      import('../../features/vault/VaultView/VaultView').then((module) => ({
        default: module.VaultView,
      })),
    ),
  },
}

/** Виды середины в порядке полосы (MAIN_VIEW_IDS). */
export const MAIN_VIEWS: readonly ViewDescriptor<MainViewId>[] = MAIN_VIEW_IDS.map((id) => ({
  id,
  ...MAIN_VIEW_PARTS[id],
}))

/**
 * Вид середины, чья кнопка стоит внизу левой полосы над настройками, а не в полосе видов
 * середины: статистику смотрят изредка, а полоса - для того, с чем работают весь день.
 */
export const FOOTER_MAIN_VIEW_ID: MainViewId = 'statistics'

/** Кнопки полосы видов середины - все виды, кроме того, что внизу левой полосы. */
export const MAIN_BAR_VIEWS = MAIN_VIEWS.filter((view) => view.id !== FOOTER_MAIN_VIEW_ID)
