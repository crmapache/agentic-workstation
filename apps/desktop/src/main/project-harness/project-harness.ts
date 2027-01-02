import { resolve } from 'node:path'

import { isRecord } from '@shared/records'

import type { JsonFile } from '../storage/json-file'
import { setHarnessReadOnly } from './harness-file'
import { HarnessRefusal } from './harness-refusal'
import { realPathOf, worktreeOrigin } from './project-origin'

type Entry = { isOn: boolean }

export type StoredProjectHarness = { projects: Record<string, Entry> }

/** Что действует в папке: настройка исходного проекта. Обычный проект - null. */
export type HarnessPolicy = {
  /** Папка проекта, которому принадлежит настройка: у worktree - исходного. */
  root: string
}

/** Кому из служб запуска нужна настройка. */
export type HarnessPolicies = {
  /** Настройка для папки; обычный проект - null, настройка не читается - HarnessRefusal. */
  policyOf: (path: string) => HarnessPolicy | null
  /** Отрезан ли личный слой; настройка не читается - да: запуск всё равно откажет. */
  isIsolated: (path: string) => boolean
}

/** Записи с диска; не та форма - null: молча счесть проекты обычными нельзя. */
const entriesOf = (value: unknown): Map<string, Entry> | null => {
  const projects = isRecord(value) ? value['projects'] : null

  if (!isRecord(projects)) return null

  const entries = new Map<string, Entry>()

  for (const [path, entry] of Object.entries(projects)) {
    if (!isRecord(entry) || typeof entry['isOn'] !== 'boolean') return null

    entries.set(path, { isOn: entry['isOn'] })
  }

  return entries
}

/**
 * Настройка «только проектный харнес» (ADR 0319), по папкам проектов, в данных IDE: в самом проекте
 * её поменял бы ИИ. Меняют её только каналы окна
 * (main/ipc/project-harness-handlers.ts) - инструмента для ИИ и пути с телефона нет.
 *
 * Файл есть, но не читается - отказ каждому запуску до следующей правки человеком: какие
 * проекты были отрезаны, уже не узнать, а полный уровень взамен - то, чего быть не должно.
 */
export class ProjectHarness implements HarnessPolicies {
  private readonly listeners = new Set<(root: string) => void>()

  private constructor(
    private readonly file: JsonFile<StoredProjectHarness>,
    private entries: Map<string, Entry> | null,
  ) {}

  static async load(file: JsonFile<StoredProjectHarness>): Promise<ProjectHarness> {
    const entries = (await file.exists()) ? entriesOf(await file.read()) : new Map<string, Entry>()

    if (!entries) console.warn('[project-harness] настройка проектов не прочиталась')

    return new ProjectHarness(file, entries)
  }

  /** Файл настройки цел: иначе запуски отказывают, а вид Harness говорит почему. */
  get isReadable(): boolean {
    return this.entries !== null
  }

  /** Настройка для папки проекта или его worktree; обычный проект - null. */
  policyOf(path: string): HarnessPolicy | null {
    if (!this.entries) throw new HarnessRefusal('store')

    const root = this.rootOf(path)
    const entry = root === null ? undefined : this.entries.get(root)

    return root !== null && entry?.isOn ? { root } : null
  }

  isIsolated(path: string): boolean {
    return this.entries === null || this.policyOf(path) !== null
  }

  /** Папка, чья запись действует: сам проект, он же без ссылок, исходный проект worktree. */
  ownerOf(path: string): string {
    return this.rootOf(path) ?? worktreeOrigin(path) ?? resolve(path)
  }

  /** Перемена настройки проекта: процессы его разговоров перезапускаются, окно обновляется. */
  onChange(listener: (root: string) => void): void {
    this.listeners.add(listener)
  }

  async set(path: string, isOn: boolean): Promise<void> {
    const root = this.ownerOf(path)

    await this.change(root, { isOn })
    await setHarnessReadOnly(root, isOn)
  }

  private rootOf(path: string): string | null {
    const { entries } = this
    const known = [resolve(path), realPathOf(path)].find((one) => entries?.has(one))

    if (known) return known

    const origin = worktreeOrigin(path)

    return origin === null
      ? null
      : ([origin, realPathOf(origin)].find((one) => entries?.has(one)) ?? null)
  }

  /** Сначала диск, потом память: настройка, которая не записалась, не должна выглядеть включённой. */
  private async change(root: string, entry: Entry): Promise<void> {
    const entries = new Map(this.entries ?? [])

    entries.set(root, entry)
    await this.file.write({ projects: Object.fromEntries(entries) })
    this.entries = entries

    for (const listener of this.listeners) listener(root)
  }
}
