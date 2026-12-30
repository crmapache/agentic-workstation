import type { SaveRequest } from '../artifacts/artifact-service'
import type { TrackerPlace } from '../tracker/tracker-spaces'
import { ArgumentError } from '../connectors/kinds/native-tools'
import type {
  PanelPort,
  TasksPort,
  TrackerPort,
  ProjectsPort,
  ArtifactsPort,
  WorkstationPorts,
  ScopedScenariosPort,
} from './workstation-link'

/** Проект, где человек сузил коннектор самой IDE: разговорам его там не видно. */
const closed = (path: string) =>
  new ArgumentError(`Agentic Workstation is turned off for ${path}: the person chose its projects.`)

const scopedProjects = (
  projects: ProjectsPort,
  allowed: (path: string) => boolean,
): ProjectsPort => ({
  state: () => {
    const state = projects.state()

    return {
      ...state,
      projects: state.projects.filter((project) => allowed(project.rootPath)),
      recentProjects: state.recentProjects.filter((project) => allowed(project.rootPath)),
    }
  },
  open: (rootPath) => {
    if (!allowed(rootPath)) throw closed(rootPath)

    return projects.open(rootPath)
  },
})

/** Действие с путём проекта - только в разрешённом проекте, иначе отказ. */
const inProjectOf =
  (allowed: (path: string) => boolean) =>
  <A extends unknown[], R>(act: (path: string, ...rest: A) => R) =>
  (path: string, ...rest: A): R => {
    if (!allowed(path)) throw closed(path)

    return act(path, ...rest)
  }

/**
 * Сценарии в пределах проектов: очереди и прогоны чужих проектов не видны, действие по id чужой
 * очереди или прогона и по пути чужого проекта - отказ. Каждый метод обёрнут явно, без «остальное
 * как есть»: новый метод порта без обёртки не соберётся (ScopedScenariosPort).
 */
const scopedScenarios = (
  scenarios: ScopedScenariosPort,
  allowed: (path: string) => boolean,
): ScopedScenariosPort => {
  const view = () => {
    const all = scenarios.queuesView()

    return {
      queues: all.queues.filter((queue) => allowed(queue.projectPath)),
      live: all.live.filter((run) => allowed(run.projectPath)),
      folders: all.folders.filter((line) => allowed(line.projectPath)),
    }
  }
  const queueOf = (queueId: string) => {
    const queue = scenarios.queuesView().queues.find((one) => one.id === queueId)

    if (queue && !allowed(queue.projectPath)) throw closed(queue.projectPath)
  }
  const runOf = (runId: string) => {
    const queue = scenarios
      .queuesView()
      .queues.find((one) => one.items.some((item) => item.runId === runId))

    if (queue && !allowed(queue.projectPath)) throw closed(queue.projectPath)
  }
  const inProject = inProjectOf(allowed)

  return {
    queuesView: view,
    act: (queueId, action) => {
      queueOf(queueId)

      return scenarios.act(queueId, action)
    },
    carryOn: (runId) => {
      runOf(runId)

      return scenarios.carryOn(runId)
    },
    start: (request) => {
      if (!allowed(request.projectPath)) throw closed(request.projectPath)
      if (request.target.kind === 'queue') queueOf(request.target.queueId)

      return scenarios.start(request)
    },
    run: inProject((path, runId) => scenarios.run(path, runId)),
    control: inProject((path, ...rest) => scenarios.control(path, ...rest)),
    answer: inProject((path, ...rest) => scenarios.answer(path, ...rest)),
    tell: inProject((path, ...rest) => scenarios.tell(path, ...rest)),
    shelves: inProject((path) => scenarios.shelves(path)),
    fetch: inProject((path, ...rest) => scenarios.fetch(path, ...rest)),
    save: inProject((path, ...rest) => scenarios.save(path, ...rest)),
    delete: inProject((path, ...rest) => scenarios.delete(path, ...rest)),
    schedule: inProject((path, hour) => scenarios.schedule(path, hour)),
    unschedule: inProject((path, scheduleId) => scenarios.unschedule(path, scheduleId)),
  }
}

/** Задания и их прогоны - только разрешённых проектов: чужие не видны и по id. */
const scopedTasks = (tasks: TasksPort, allowed: (path: string) => boolean): TasksPort => {
  const taskOf = (taskId: string) => {
    const task = tasks.task(taskId)

    if (task && !allowed(task.projectPath)) throw closed(task.projectPath)
  }
  const runOf = (runId: string) => {
    const run = tasks.run(runId)

    if (run && !allowed(run.projectPath)) throw closed(run.projectPath)
  }

  return {
    view: () => {
      const view = tasks.view()

      return {
        ...view,
        tasks: view.tasks.filter((task) => allowed(task.projectPath)),
        runs: view.runs.filter((run) => allowed(run.projectPath)),
      }
    },
    task: (taskId) => {
      taskOf(taskId)

      return tasks.task(taskId)
    },
    run: (runId) => {
      runOf(runId)

      return tasks.run(runId)
    },
    save: (draft) => {
      if (!allowed(draft.projectPath)) throw closed(draft.projectPath)
      if (draft.id) taskOf(draft.id)

      return tasks.save(draft)
    },
    remove: (taskId) => (taskOf(taskId), tasks.remove(taskId)),
    setEnabled: (taskId, enabled) => (taskOf(taskId), tasks.setEnabled(taskId, enabled)),
    skipNext: (taskId, skip) => (taskOf(taskId), tasks.skipNext(taskId, skip)),
    runNow: (taskId, said) => (taskOf(taskId), tasks.runNow(taskId, said)),
    stop: (runId) => (runOf(runId), tasks.stop(runId)),
    tell: (runId, text) => (runOf(runId), tasks.tell(runId, text)),
    wake: (runId) => (runOf(runId), tasks.wake(runId)),
  }
}

/**
 * Трекер - только доски разрешённых проектов. id карточек, колонок и листов чужой доски сервис и
 * так отклоняет (wrongBoard): доска - пространство проекта, а не общий список.
 */
const scopedTracker = (tracker: TrackerPort, allowed: (path: string) => boolean): TrackerPort => {
  const check = (place: TrackerPlace) => {
    if (!allowed(place.rootPath)) throw closed(place.rootPath)
  }

  return {
    board: (place) => (check(place), tracker.board(place)),
    apply: (place, op, author) => (check(place), tracker.apply(place, op, author)),
    comments: (place, cardId) => (check(place), tracker.comments(place, cardId)),
    // Файлы с диска разговор и так читает сам; в чужую доску комментарий не ляжет - apply.
    stagePaths: (paths) => tracker.stagePaths(paths),
    discardStaged: (ids) => tracker.discardStaged(ids),
    localPath: (place, fileId) => (check(place), tracker.localPath(place, fileId)),
    send: (place, request) => (check(place), tracker.send(place, request)),
    // Доска чужого проекта разговору не видна - и путь к ней тоже.
    pathsOf: (id) => tracker.pathsOf(id).filter(allowed),
    // И карточка по номеру: номер чужой доски - как карточки нет.
    cardByNumber: (number) => {
      const id = tracker.cardByNumber(number)

      return id && tracker.pathsOf(id).some(allowed) ? id : null
    },
  }
}

/**
 * Панель провайдера, где видны только разговоры разрешённых проектов: разговор чужого проекта не
 * виден и по id, новый разговор и история - только в разрешённом. Каждый метод обёрнут явно
 * (PanelPort): новый метод без обёртки не соберётся.
 */
const scopedPanel = (port: PanelPort, allowed: (path: string) => boolean): PanelPort => {
  const inProject = inProjectOf(allowed)
  const owned = (conversationId: string) => {
    const conversation = port.getState().conversations.find((one) => one.id === conversationId)

    if (conversation && !allowed(conversation.projectPath)) throw closed(conversation.projectPath)
  }
  const { newTabMode } = port

  return {
    provider: port.provider,
    info: () => port.info(),
    getState: () => {
      const state = port.getState()

      return {
        ...state,
        conversations: state.conversations.filter((one) => allowed(one.projectPath)),
      }
    },
    getFeed: (conversationId) => (owned(conversationId), port.getFeed(conversationId)),
    send: (conversationId, ...rest) => (owned(conversationId), port.send(conversationId, ...rest)),
    enqueue: (conversationId, ...rest) => (
      owned(conversationId),
      port.enqueue(conversationId, ...rest)
    ),
    interrupt: (conversationId) => (owned(conversationId), port.interrupt(conversationId)),
    history: inProject((path) => port.history(path)),
    openHistory: inProject((path, sessionId) => port.openHistory(path, sessionId)),
    newConversation: inProject((path, options) => port.newConversation(path, options)),
    newTabMode: newTabMode && inProject((path) => newTabMode(path)),
  }
}

/**
 * Артефакты - страниц разрешённых проектов: сделанная в закрытом проекте не видна и по id. Страница с
 * другого компьютера узнаётся по своему проекту здесь (ADR 0282).
 */
const scopedArtifacts = (
  port: ArtifactsPort,
  allowed: (path: string) => boolean,
): ArtifactsPort => {
  const isOpen = (id: string) => {
    const path = port.projectOf(id)

    return path === null || allowed(path)
  }
  const check = (id: string) => {
    if (!isOpen(id)) throw closed(port.projectOf(id) ?? id)
  }
  const checkSave = ({ id, project }: Pick<SaveRequest, 'id' | 'project'>) => {
    if (id !== null) check(id)
    if (project && !allowed(project.path)) throw closed(project.path)
  }

  return {
    has: (id) => port.has(id) && isOpen(id),
    isTrashed: (id) => isOpen(id) && port.isTrashed(id),
    projectOf: (id) => port.projectOf(id),
    card: (id) => (isOpen(id) ? port.card(id) : null),
    list: async (path) => (await port.list(path)).filter((card) => isOpen(card.id)),
    save: (request) => (checkSave(request), port.save(request)),
    // Черновик - папка самого агента: проекта у него ещё нет.
    checkCanvas: (request) => port.checkCanvas(request),
    saveCanvas: (request) => (checkSave(request), port.saveCanvas(request)),
    versions: (id) => (check(id), port.versions(id)),
    read: (id, version) => (check(id), port.read(id, version)),
    threads: (id) => (check(id), port.threads(id)),
    reply: (id, ...rest) => (check(id), port.reply(id, ...rest)),
    share: (id, access) => (check(id), port.share(id, access)),
  }
}

/**
 * Порты самой IDE в пределах проектов, где человек оставил коннектор (ADR 0090): сужение по
 * проектам - не только видимость сервера, но и граница того, чем разговор управляет. Разговор
 * проекта A не трогает очереди, задания, доску трекера и разговоры проекта B, где коннектор
 * выключен.
 */
export const scopedPorts = (
  ports: WorkstationPorts,
  allowed: (path: string) => boolean,
): WorkstationPorts => ({
  projects: scopedProjects(ports.projects, allowed),
  scenarios: scopedScenarios(ports.scenarios, allowed),
  tasks: scopedTasks(ports.tasks, allowed),
  tracker: scopedTracker(ports.tracker, allowed),
  panels: () => ports.panels().map((port) => scopedPanel(port, allowed)),
  artifacts: () => scopedArtifacts(ports.artifacts(), allowed),
  // Календарь и обновление - на всю IDE, а не на проект: сужать нечего.
  calendar: ports.calendar,
  updates: ports.updates,
  // Харнесс - проекта вызова: чужой проект разговору не виден, как его очереди и доска.
  harness: () => {
    const harness = ports.harness()

    return (
      harness && {
        state: (projectPath) => {
          if (projectPath !== null && !allowed(projectPath)) throw closed(projectPath)

          return harness.state(projectPath)
        },
      }
    )
  },
})
