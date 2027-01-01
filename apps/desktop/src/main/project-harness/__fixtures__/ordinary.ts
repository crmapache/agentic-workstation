import type { HarnessPolicies } from '../project-harness'
import type { ProviderHarness } from '../provider-harness'
import type { CodexIsolation } from '../../codex/isolation/codex-isolation'

/** Обычный проект для тестов, которым «только проектный харнес» (ADR 0319) безразличен. */
export const ORDINARY_POLICIES: HarnessPolicies = {
  policyOf: () => null,
  isIsolated: () => false,
}

export const ORDINARY_HARNESS: ProviderHarness = {
  isIsolated: () => false,
  env: () => ({}),
  admit: () => undefined,
}

/** Codex без отрезания: до open дело не доходит - политики у проекта нет. */
export const ORDINARY_CODEX = ORDINARY_POLICIES as unknown as CodexIsolation
