import { HarnessRefusal } from '../project-harness/harness-refusal'
import type { HarnessPolicies } from '../project-harness/project-harness'
import { providerHarness } from '../project-harness/provider-harness'
import type { SessionWires, SessionProcess } from '../scenarios/engine/scenario-session'
import type { ScenarioProvider } from './scenario-provider'

/** Процесс, которого не будет: движок слышит выход до первого слова, с причиной словами. */
const refusedProcess = (wires: Pick<SessionWires, 'onExit'>, reason: string): SessionProcess => {
  let isStopped = false

  queueMicrotask(() => {
    if (!isStopped) wires.onExit(null, reason)
  })

  return {
    isAlive: false,
    write: () => undefined,
    control: () => Promise.reject(new Error(reason)),
    respond: () => undefined,
    stop: () => {
      isStopped = true

      return Promise.resolve()
    },
  }
}

/**
 * Затвор проекта «только проектный харнес» (ADR 0319) перед исполнителем провайдера: сценарии,
 * задания, черновики и служебные вопросы. Провайдер, который без личного слоя не умеет, отказывает
 * словами ещё до процесса; кто умеет - отрезает его сам. Один на всех: мимо исполнителя работу без
 * вкладки не поднять.
 */
export const harnessGate = (
  provider: ScenarioProvider,
  policies: HarnessPolicies,
): ScenarioProvider => {
  const { admit } = providerHarness(provider.id, () => policies)
  const refusalIn = (...places: readonly (string | null)[]): string | null => {
    try {
      for (const place of places) if (place !== null) admit(place, '')

      return null
    } catch (error) {
      if (error instanceof HarnessRefusal) return error.message

      throw error
    }
  }

  return {
    ...provider,
    spawn: (spec, place, wires) => {
      const refusal = refusalIn(place.projectPath, place.cwd)

      return refusal === null ? provider.spawn(spec, place, wires) : refusedProcess(wires, refusal)
    },
    askOnce: (ask) => {
      const refusal = refusalIn(ask.projectPath)

      return refusal === null ? provider.askOnce(ask) : Promise.resolve({ error: refusal })
    },
    suggestTitle: (description, projectPath) =>
      refusalIn(projectPath) === null
        ? provider.suggestTitle(description, projectPath)
        : Promise.resolve(null),
    draft: (projectPath, draftId, description, scope) => {
      const refusal = refusalIn(projectPath)

      return refusal === null
        ? provider.draft(projectPath, draftId, description, scope)
        : Promise.resolve({ ok: false, error: refusal, cancelled: false })
    },
  }
}
