import { join } from 'node:path'

import { JsonFile } from '../storage/json-file'
import type { StoredCleanBook } from './clean-book'
import { CleanBook } from './clean-book'
import type { StoredProjectHarness } from './project-harness'
import { ProjectHarness } from './project-harness'

/** Всё, что запускам нужно для проектов «только проектный харнес» (ADR 0319). */
export type HarnessRuntime = {
  harness: ProjectHarness
  /** Журналы разговоров без личного - общая книга Claude Code и Codex. */
  book: CleanBook
  /** Данные IDE: файлы запуска, профили Codex и скиллы IDE - здесь, а не в личных папках. */
  dataDir: string
}

/** До панелей провайдеров: первый же процесс должен знать, что в проекте отрезано. */
export const loadHarnessRuntime = async (dataDir: string): Promise<HarnessRuntime> => {
  const dir = join(dataDir, 'project-harness')
  const harness = await ProjectHarness.load(
    new JsonFile<StoredProjectHarness>(join(dir, 'projects.json')),
  )

  return {
    harness,
    book: await CleanBook.load(new JsonFile<StoredCleanBook>(join(dir, 'clean-journals.json'))),
    dataDir,
  }
}
