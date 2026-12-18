import { join } from 'node:path'

import type { CloudWatcher } from '../cloud/cloud-setup'
import { broadcast } from '../ipc/broadcast'
import type { ScenarioService } from '../scenarios/scenario-service'
import { JsonFile } from '../storage/json-file'
import { TrackerAutoRuns } from './tracker-auto-runs'
import type { StoredTracker } from './tracker-book'
import { TrackerBook } from './tracker-book'
import { TrackerRuns } from './tracker-runs'
import { TrackerService } from './tracker-service'

export type TrackerRuntime = {
  tracker: TrackerService
  runs: TrackerRuns
  /** Книга трекера - облаку (cloud-setup.ts) вместе с книгой хранилища. */
  book: TrackerBook
  /** Сверка с облаком: срок архива и запуск в срок ждут её (ADR 0102, 0103). */
  watcher: CloudWatcher
  /**
   * Слушатель любой перемены трекера (TrackerService.revision растёт) - один, его ставит
   * проводка IDE: телефон перечитывает доску и задачи (ADR 0232).
   */
  onChanged: (listener: () => void) => void
  /** Выход из IDE, шаг первый - до облака: запуск в срок гаснет и больше ничего не поднимет. */
  stopAutoRuns: () => Promise<void>
  /** Выход из IDE, шаг второй - после облака: его последний заход ещё пишет в книгу. */
  shutdown: () => Promise<void>
}

/**
 * Трекер задач (ADR 0101) со связкой со сценариями и запуском карточек в срок (ADR 0103).
 * Поднимается после сценариев: связи карточек читают их очереди. Облако (ADR 0102) - своё
 * (cloud-setup.ts): трекер отдаёт ему книгу и слушает сверку.
 */
export const startTracker = async (setup: {
  dataDir: string
  scenarios: ScenarioService
}): Promise<TrackerRuntime> => {
  const book = await TrackerBook.load(
    new JsonFile<StoredTracker>(join(setup.dataDir, 'tracker.json'), { mode: 0o600 }),
  )
  let changed: (() => void) | null = null
  const tracker = new TrackerService({
    book,
    events: {
      onBoard: (board) => broadcast('tracker:changed', board),
      onChange: () => changed?.(),
    },
    // Срок архива и запуск в срок - после сверки с облаком: по устаревшей копии машина удалила бы
    // проект, который на другой машине уже вернули, или запустила бы уже сделанное там.
    waitForSync: true,
  })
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

  return {
    tracker,
    runs,
    book,
    watcher: {
      synced: (startedAt) => {
        tracker.markSynced(startedAt)
        void autoRuns.tick()
      },
      // Копия устарела - срок архива и запуск в срок ждут захода.
      stale: () => tracker.markStale(),
      // Облака нет или оно не может работать: сверяться не с чем, своя книга - правда, и сроки,
      // пропущенные, пока IDE была закрыта, наверстываются сразу, а не со следующего такта.
      local: () => {
        tracker.markSynced()
        void autoRuns.tick()
      },
    },
    onChanged: (listener) => {
      changed = listener
    },
    stopAutoRuns: () => autoRuns.stop(),
    shutdown: () => tracker.close(),
  }
}
