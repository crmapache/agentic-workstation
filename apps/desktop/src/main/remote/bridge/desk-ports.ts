import type { CommitPushResult } from '@shared/commit-push'
import type { CapsuleView, CapsuleAction } from '@shared/computer'
import type { FileRead } from '@shared/fs'
import type { GitHead, GitChanges, GitHeadFile, GitPushInfo, GitLineStats } from '@shared/git'

import type { SecretsService } from '../../secrets/secrets-service'
import type { TaskService } from '../../tasks/task-service'

/**
 * Стол IDE сверх проектов для телефона (ADR 0259-0261): задания, хранилище, изменения git и
 * Computer Use - те же публичные действия сервисов, что зовёт окно. Поднимаются они после Remote
 * Control, и проводка заполняет ручку позже, как календарь и уведомления.
 */

/** Задания по расписанию и поручения (TaskService): как вид Tasks окна. */
export type TasksSources = Pick<
  TaskService,
  | 'view'
  | 'run'
  | 'goal'
  | 'log'
  | 'runNow'
  | 'setEnabled'
  | 'skipNext'
  | 'stop'
  | 'tell'
  | 'resume'
  | 'again'
  | 'wake'
  | 'openChat'
>

/** Хранилище секретов (SecretsService): записи проекта без значений и правка формой, как у окна. */
export type VaultSources = Pick<SecretsService, 'view' | 'save'>

/**
 * Изменения git проекта: список и счёт строк держит сервис статуса (он же их перечитывает), файл в
 * последнем коммите и рабочий файл - левая и правая сторона разницы, Commit and push - кнопка шапки.
 */
export type GitSources = {
  changes: (rootPath: string) => Promise<GitChanges>
  lineStats: (rootPath: string) => Promise<GitLineStats | null>
  head: (rootPath: string) => Promise<GitHead | null>
  /** Сколько коммитов ветки ещё не ушло (git:getPushInfo); null - ветки нет или git не ответил. */
  pushInfo: (rootPath: string) => Promise<GitPushInfo | null>
  headFile: (rootPath: string, path: string) => Promise<GitHeadFile>
  /** Файл, как он лежит в папке проекта, - чтением редактора (путь - только внутри проекта). */
  workingFile: (rootPath: string, path: string) => Promise<FileRead>
  commitPush: (rootPath: string) => Promise<CommitPushResult>
}

/** Капсула Computer Use: что на экране и её кнопки (computer:capsule, computer:control). */
export type ComputerSources = {
  view: () => CapsuleView | null
  /** Чей разговор держит экран; свободен - null. */
  holding: () => string | null
  control: (action: CapsuleAction) => CapsuleView | null
}

export type DeskSources = {
  tasks: TasksSources
  vault: VaultSources
  git: GitSources
  computer: ComputerSources
}

/**
 * Ручка стола. Номера перемен заданий и хранилища растит RemoteService (tasksChanged,
 * vaultChanged): своего счётчика у сервисов нет. Пока sources нет - команды отказывают, а в
 * инвентаре нет поля desk.
 */
export type DeskPort = { sources: DeskSources | null; tasks: number; vault: number }
