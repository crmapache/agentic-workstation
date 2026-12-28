import { join } from 'node:path'

import type { AttachmentGuardState } from '@shared/attachments'
import { isRecord } from '@shared/records'

import { JsonFile } from '../storage/json-file'

/** Проекты с диска: только непустые строки; остальное - мусор. */
const parseGuard = (value: unknown): AttachmentGuardState => {
  const projects = isRecord(value) ? value['projects'] : null

  return {
    projects: Array.isArray(projects)
      ? projects.filter((path): path is string => typeof path === 'string' && path !== '')
      : [],
  }
}

/**
 * Замок проектов (ADR 0302): откуда ИИ прикладывает людям только проверенные файлы. Читается до
 * шлюза коннекторов: первый же вызов разговора обязан знать, закрыт ли проект. Ключ - путь проекта,
 * как у доступности коннекторов.
 */
export class AttachmentGuard {
  private constructor(
    private state: AttachmentGuardState,
    private readonly file: JsonFile<AttachmentGuardState>,
  ) {}

  static async open(userData: string): Promise<AttachmentGuard> {
    const file = new JsonFile<AttachmentGuardState>(join(userData, 'attachment-guard.json'))

    return new AttachmentGuard(parseGuard(await file.read()), file)
  }

  get value(): AttachmentGuardState {
    return this.state
  }

  covers(projectPath: string | null | undefined): boolean {
    return Boolean(projectPath) && this.state.projects.includes(projectPath ?? '')
  }

  /** false - уже так и было. В работу встаёт только записанное. */
  async set(projectPath: string, isOn: boolean): Promise<boolean> {
    if (this.covers(projectPath) === isOn) return false

    const others = this.state.projects.filter((path) => path !== projectPath)
    const next = { projects: isOn ? [...others, projectPath] : others }

    await this.file.write(next)
    this.state = next

    return true
  }
}
