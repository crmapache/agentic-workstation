import type { ScenariosView } from '@shared/claude-scenario-view'

import type { Delivery } from '../agent/delivery'
import type { ScenarioService } from '../../claude/scenario/scenario-service'
import { openProjectKey } from './inventory'
import { runFact, liveFact, queueFact, scenariosFact } from './scenario-facts'

/**
 * Сценарии телефону фактами проекта (sendList / sendLive / scenarioRun в ACC): полки - когда
 * они меняются, очередь - своим фактом, идущие прогоны - лёгким фактом первого экрана, запись
 * прогона - по слоту на прогон. Отправку и «не изменилось - не слать» решает Delivery.
 */
export class ScenarioFacts {
  private readonly unwatch: () => void

  constructor(
    private readonly scenarios: ScenarioService,
    private readonly delivery: Delivery,
  ) {
    this.unwatch = scenarios.watch({
      onView: (projectPath, view) => this.view(projectPath, view),
      onLive: (projectPath, runs) =>
        this.delivery.fact(openProjectKey(projectPath), liveFact(runs)),
      onRun: (projectPath, run) => this.delivery.fact(openProjectKey(projectPath), runFact(run)),
    })
  }

  /** Всё о сценариях проекта - ответ на просьбу `scenarios`. */
  async publish(projectPath: string): Promise<void> {
    this.view(projectPath, await this.scenarios.list(projectPath))
    this.delivery.fact(openProjectKey(projectPath), liveFact(this.scenarios.live(projectPath)))
  }

  stop(): void {
    this.unwatch()
  }

  private view(projectPath: string, view: ScenariosView) {
    const key = openProjectKey(projectPath)

    this.delivery.fact(key, scenariosFact(view))
    this.delivery.fact(key, queueFact(view.queue, view.queueUnread))
  }
}
