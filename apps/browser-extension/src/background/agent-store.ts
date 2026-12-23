import { ownTabs, emptyState, agentTraces, parseAgentState } from './agent-state.utils'
import type { OwnTab, AgentState, AgentTraces } from './agent-state.utils'

const STATE_KEY = 'agentState'

/** Сколько после старта Chrome ловить группы агента, которые он восстанавливает не сразу. */
const STARTUP_MS = 60_000

/**
 * Память о вкладках агентов и их группе в storage.local: сервис-воркер засыпает, расширение
 * перезагружается на новую сборку, Chrome перезапускается - а вкладки остаются. Одна на
 * AgentTabs (чьи вкладки) и AgentGroup (где они стоят).
 */
export class AgentStore {
  state: AgentState = emptyState()
  /** Состояние прочитано: до этого решать о вкладках не по чему. */
  readonly ready: Promise<void>
  private traces: (AgentTraces & { until: number }) | null = null
  private writing: Promise<void> = Promise.resolve()

  constructor() {
    this.ready = this.load()
  }

  /**
   * Chrome перезапустился: id вкладок и групп розданы заново, и прежние записи - уже не про них.
   * Остаются следы, по которым узнаются восстановленные вкладки. Второй раз за жизнь воркера не
   * действует: записи с тех пор - уже новые вкладки.
   */
  chromeStarted(): void {
    if (this.traces) return

    this.traces = { ...agentTraces(this.state), until: Date.now() + STARTUP_MS }
    this.state = emptyState()
  }

  /** Следы прошлого запуска Chrome, пока он ещё возвращает вкладки; потом - null. */
  restored(): AgentTraces | null {
    return this.traces && Date.now() < this.traces.until ? this.traces : null
  }

  /** Вкладки агентов обеих IDE. */
  own(): Map<number, OwnTab> {
    return ownTabs(this.state)
  }

  /** Вкладки проверок заданий: активными им быть нельзя. */
  hidden(): Set<number> {
    return new Set([...this.own()].filter(([, tab]) => tab.hidden).map(([id]) => id))
  }

  save(): Promise<void> {
    this.writing = this.writing
      .then(() => chrome.storage.local.set({ [STATE_KEY]: this.state }))
      .catch(() => undefined)

    return this.writing
  }

  /**
   * О старте Chrome говорит runtime.onStartup, но IDE на связи бывает раньше него, и её первая
   * сводка разобрала бы восстановленную группу, ещё не зная, чьи в ней вкладки. Поэтому старт
   * виден и так: ни одной вкладки из записей больше нет.
   */
  private async load(): Promise<void> {
    const stored = await chrome.storage.local.get(STATE_KEY)

    this.state = parseAgentState(stored[STATE_KEY])

    const own = this.own()

    if (own.size && !(await chrome.tabs.query({})).some((tab) => own.has(tab.id ?? -1))) {
      this.chromeStarted()
    }
  }
}
