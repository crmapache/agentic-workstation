import { copyFile, constants } from 'node:fs/promises'
import { join } from 'node:path'

import type { ProviderId } from '@shared/providers'

import type { CloudFiles } from '../cloud/cloud-parts'
import type { CloudWatcher } from '../cloud/cloud-setup'
import { FileStore } from '../cloud/file-store'
import type { IdePrefsService } from '../ide-prefs/ide-prefs-service'
import { broadcast } from '../ipc/broadcast'
import { askProviderOf } from '../providers/ask-provider'
import type { ScenarioProvider } from '../providers/scenario-provider'
import type { ScenarioService } from '../scenarios/scenario-service'
import { JsonFile } from '../storage/json-file'
import { TrackerAutoRuns } from './tracker-auto-runs'
import type { StoredTracker } from './tracker-book'
import { TrackerBook } from './tracker-book'
import { TrackerFileDesk } from './tracker-file-desk'
import { TrackerFileSync } from './tracker-file-sync'
import { hasFlows } from './tracker-lists-heal'
import { TrackerRuns } from './tracker-runs'
import { TrackerService } from './tracker-service'
import type { TrackerSorts } from './tracker-sorts'
import { trackerSorts } from './tracker-sorts'
import { TrackerTree } from './tracker-tree'

export type TrackerRuntime = {
  tracker: TrackerService
  runs: TrackerRuns
  /** Сортировка задач группы ИИ в фоне (ADR 0275). */
  sorts: TrackerSorts
  /** Книга трекера - облаку (cloud-setup.ts) вместе с книгой хранилища. */
  book: TrackerBook
  /** Сверка с облаком: срок архива и запуск в срок ждут её (ADR 0102, 0103). */
  watcher: CloudWatcher
  /** Файлы комментариев (ADR 0236): окну и модели - положить, скачать, показать, открыть. */
  files: TrackerFileDesk
  /** Сколько проектов держат на доске хотя бы одну живую карточку. */
  boardCount: () => number
  /** Убрать удалённые файлы из облака и с диска сейчас, а не со следующим обходом. */
  purgeFiles: () => Promise<void>
  /** Скачать файлы комментариев, которых здесь нет (перед сменой аккаунта); сколько не вышло. */
  gatherFiles: () => Promise<number>
  /** Части файлов в облаке: проводка IDE подключает облако, когда оно поднялось. */
  connectFiles: (cloud: () => CloudFiles | null) => void
  /**
   * Слушатель любой перемены трекера (TrackerService.revision растёт) - один, его ставит
   * проводка IDE: телефон перечитывает доску и задачи (ADR 0232).
   */
  onChanged: (listener: () => void) => void
  /**
   * Выход из IDE, шаг первый - до облака: запуск в срок гаснет и больше ничего не поднимет, вопросы
   * сортировки обрываются.
   */
  stopAutoRuns: () => Promise<void>
  /** Выход из IDE, шаг второй - после облака: его последний заход ещё пишет в книгу. */
  shutdown: () => Promise<void>
}

/** Как часто убираются удалённые файлы комментариев, пролежавшие срок (ADR 0236). */
const FILE_PURGE_EVERY_MS = 6 * 60 * 60 * 1000

/** Копия книги до первого перевода; вторая поверх первой не пишется - там уже переведённое. */
const keepCopy = async (path: string) => {
  try {
    await copyFile(path, `${path}.before-lists`, constants.COPYFILE_EXCL)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST')
      console.warn('[tracker] копия книги до перевода не записалась:', error)
  }
}

/**
 * Трекер задач (ADR 0101) со связкой со сценариями и запуском карточек в срок (ADR 0103).
 * Поднимается после сценариев: связи карточек читают их очереди. Облако (ADR 0102) - своё
 * (cloud-setup.ts): трекер отдаёт ему книгу и слушает сверку.
 */
export const startTracker = async (setup: {
  dataDir: string
  scenarios: ScenarioService
  /** Исполнители провайдеров: сортировка спрашивает их разовым вопросом (ADR 0204). */
  runners: ReadonlyMap<ProviderId, ScenarioProvider>
  idePrefs: Pick<IdePrefsService, 'value'>
}): Promise<TrackerRuntime> => {
  const path = join(setup.dataDir, 'tracker.json')
  const book = await TrackerBook.load(new JsonFile<StoredTracker>(path, { mode: 0o600 }))

  // Доски прежних версий сейчас переведутся в листы (ADR 0289): как они были - остаётся рядом.
  if (hasFlows(book)) await keepCopy(path)

  let changed: (() => void) | null = null
  const store = new FileStore(join(setup.dataDir, 'tracker-files'))

  await store.scan()

  const tracker = new TrackerService({
    book,
    events: {
      onBoard: (board) => broadcast('tracker:changed', board),
      onChange: () => {
        broadcast('tracker:touched', undefined)
        changed?.()
      },
    },
    // Срок архива и запуск в срок - после сверки с облаком: по устаревшей копии машина удалила бы
    // проект, который на другой машине уже вернули, или запустила бы уже сделанное там.
    waitForSync: true,
    files: store,
  })
  const fileSync = new TrackerFileSync(
    book,
    store,
    () => tracker.refresh(),
    () => tracker.isSynced,
  )

  tracker.setFileFacts(() => fileSync.facts())
  // Удалённые файлы уходят только по сверенной копии: старая не знает, что файл вернули.
  const purgeFiles = () => {
    if (!tracker.isSynced) return

    fileSync.purge().catch((error: unknown) => console.warn('[tracker] файлы не убрались:', error))
    // Положенные, но не приложенные файлы - и не только на старте: IDE живёт неделями.
    fileSync.sweep().catch((error: unknown) => console.warn('[tracker] папка файлов:', error))
  }
  const purging = setInterval(purgeFiles, FILE_PURGE_EVERY_MS)

  purging.unref()
  // Своя правка (новый файл) - сразу в облако; заход один, лишние сливаются.
  book.onChange((change) => {
    if (change === 'local') void fileSync.kick()
  })
  void fileSync.sweep().catch((error: unknown) => console.warn('[tracker] папка файлов:', error))
  const runs = new TrackerRuns(tracker, {
    fetch: (projectPath, id, scope) => setup.scenarios.shelves.fetch(projectPath, id, scope),
    start: (request) => setup.scenarios.start(request),
    placeholder: (request) => setup.scenarios.startPlaceholder(request),
    act: (queueId, action) => setup.scenarios.act(queueId, action),
    queues: () => setup.scenarios.queuesView().queues,
    retext: (queueId, itemId, text) => setup.scenarios.runner.retext(queueId, itemId, text),
  })
  const autoRuns = new TrackerAutoRuns(tracker, runs)

  autoRuns.start()

  const sorts = trackerSorts({
    tracker,
    ask: askProviderOf(setup.runners),
    chain: () => setup.idePrefs.value.trackerSortAi,
    cwd: join(setup.dataDir, 'tracker-sort'),
    onChange: (sortings) => broadcast('tracker:sortingsChanged', sortings),
    onSorted: (sorted) => broadcast('tracker:sorted', sorted),
    now: Date.now,
  })

  return {
    tracker,
    runs,
    sorts,
    book,
    watcher: {
      synced: (startedAt) => {
        tracker.markSynced(startedAt)
        void autoRuns.tick()
        void fileSync.kick()
        purgeFiles()
      },
      // Копия устарела - срок архива и запуск в срок ждут захода.
      stale: () => tracker.markStale(),
      // Облака нет или оно не может работать: сверяться не с чем, своя книга - правда, и сроки,
      // пропущенные, пока IDE была закрыта, наверстываются сразу, а не со следующего такта.
      local: () => {
        tracker.markSynced()
        void autoRuns.tick()
        purgeFiles()
      },
    },
    files: new TrackerFileDesk(tracker, store, fileSync),
    boardCount: () => new TrackerTree(book.records()).busySpaces(),
    purgeFiles: () => (tracker.isSynced ? fileSync.purge() : Promise.resolve()),
    gatherFiles: () => fileSync.gather(),
    connectFiles: (cloud) => fileSync.connect(cloud),
    onChanged: (listener) => {
      changed = listener
    },
    stopAutoRuns: () => {
      sorts.stopAll()

      return autoRuns.stop()
    },
    shutdown: () => {
      clearInterval(purging)
      fileSync.stop()

      return tracker.close()
    },
  }
}
