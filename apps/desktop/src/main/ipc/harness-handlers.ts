import { isHarnessLanguage } from '@shared/harness'
import type { HarnessInvokeContract } from '@shared/ipc/harness.contract'

import type { HarnessService } from '../harness/harness-service'
import type { HarnessPolicies } from '../project-harness/project-harness'
import type { WorkspaceService } from '../workspace/workspace-service'
import { assertBoolean } from './connectors-validate'
import type { InvokeHandlers } from './handle'

type HarnessChannels = keyof HarnessInvokeContract

/**
 * Проект из окна: только открытый в IDE (его путь знает workspace) или null - без проекта.
 * Чужой путь - отказ: скан читает папку, которую окно назвало.
 */
const projectOf = (workspace: WorkspaceService, value: unknown): string | null => {
  if (value === null) return null

  const known = workspace.getState().projects.some((project) => project.rootPath === value)

  if (typeof value !== 'string' || !known) throw new Error('Проект не открыт в IDE')

  return value
}

/** Проект обязателен: настройка «только проектный харнес» общих уровней не касается. */
const ownProjectOf = (workspace: WorkspaceService, value: unknown): string => {
  const project = projectOf(workspace, value)

  if (project === null) throw new Error('Нужен проект')

  return project
}

/** Отпечаток SHA-256: у файла - hex, у хука Codex - с приставкой вида. */
const HASH = /^(sha256:)?[0-9a-f]{64}(\/[\w:]+)?$/

const assertHash = (value: unknown): string => {
  if (typeof value !== 'string' || !HASH.test(value)) throw new Error('Отпечаток не тот')

  return value
}

const assertPerson = (isAiActing: () => boolean): void => {
  if (isAiActing()) throw new Error('Мышь сейчас у ИИ: настройку харнеса меняет человек')
}

export type HarnessHandlerHost = {
  workspace: WorkspaceService
  harness: HarnessService
  policies: Pick<HarnessPolicies, 'isIsolated'>
  /** Мышь сейчас у ИИ (Computer Use): нажатие в окне - не обязательно человека. */
  isAiActing: () => boolean
}

/**
 * Каналы вида Harness (ADR 0185, 0319): проверить проект, язык и отпечатки, позвать службу. Настройку
 * «только проектный харнес» и подтверждения меняет человек: пока мышью водит ИИ, они закрыты.
 */
export const createHarnessHandlers = ({
  workspace,
  harness,
  policies,
  isAiActing,
}: HarnessHandlerHost): Pick<InvokeHandlers, HarnessChannels> => ({
  'harness:state': ({ projectPath }) => harness.state(projectOf(workspace, projectPath)),
  'harness:watch': ({ projectPath, watching }) =>
    harness.watch(watching === true ? projectOf(workspace, projectPath) : undefined),
  'harness:sync': ({ projectPath }) => harness.sync(projectOf(workspace, projectPath)),
  'harness:cancel': ({ projectPath }) => harness.cancel(projectOf(workspace, projectPath)),
  'harness:setLanguage': ({ projectPath, language }) => {
    if (!isHarnessLanguage(language)) throw new Error('Язык карточек не тот')

    return harness.setLanguage(projectOf(workspace, projectPath), language)
  },
  'harness:setProjectOnly': ({ projectPath, isOn }) => {
    const project = ownProjectOf(workspace, projectPath)
    const wanted = assertBoolean(isOn, 'isOn')

    assertPerson(isAiActing)

    return harness.change(project, (desk) => desk.set(project, wanted))
  },
  'harness:approveFile': ({ projectPath, hash }) => {
    const project = ownProjectOf(workspace, projectPath)
    const shown = assertHash(hash)

    assertPerson(isAiActing)

    return harness.change(project, (desk) => desk.approveFile(project, shown))
  },
  'harness:approveHooks': ({ projectPath, hashes }) => {
    const project = ownProjectOf(workspace, projectPath)

    if (!Array.isArray(hashes)) throw new Error('Отпечатки - списком')

    const shown = hashes.map(assertHash)

    assertPerson(isAiActing)

    return harness.change(project, (desk) => desk.approveHooks(project, shown))
  },
  'harness:isProjectOnly': ({ projectPath }) =>
    policies.isIsolated(ownProjectOf(workspace, projectPath)),
})
