/** Изменения проекта на телефоне (ADR 0261): пути - от корня проекта, папок машины нет. */

/**
 * Изменённый файл. kind - modified, added, deleted, renamed, untracked, conflict; origin - прежний
 * путь переименованного. added и deleted - строки файла; null - не посчитаны: IDE считает строки
 * по проекту целиком (GitChangesWire.added и deleted), как счёт в шапке окна.
 */
export type GitFileWire = {
  path: string
  kind: string
  origin: string | null
  added: number | null
  deleted: number | null
}

/** На чём стоит репозиторий: ветка и сколько коммитов ещё не ушло; ветки нет - head коротким хешем. */
export type GitPlaceWire = { branch: string | null; commit: string | null; ahead: number | null }

/**
 * Изменения проекта. state: listed - список прочитан, notGit - папка не в git, failed - git не
 * ответил. cut - файлов больше, чем показано.
 */
export type GitChangesWire = {
  state: 'listed' | 'notGit' | 'failed'
  place: GitPlaceWire | null
  files: GitFileWire[]
  added: number
  deleted: number
  cut: boolean
}

/**
 * Строка разницы: ctx - без перемен, add, del; gap - пропущен неизменённый кусок. old и new - номера
 * строк, null - строки в той версии нет.
 */
export type DiffLineWire = {
  kind: 'ctx' | 'add' | 'del' | 'gap'
  old: number | null
  new: number | null
  text: string
}

/**
 * Разница файла с последним коммитом. state: text - строками; binary, tooBig и gone (файл больше
 * не изменён) - словами телефона. cut - показано начало, целиком - в IDE.
 */
export type GitDiffWire = {
  path: string
  state: 'text' | 'binary' | 'tooBig' | 'gone'
  lines: DiffLineWire[]
  cut: boolean
}

/**
 * Итог Commit and push (CommitPushResult окна): pushed, committed (коммит лёг, push отказал) или
 * failed с шагом stage - nothing, detached, message, commit. details - слова git, по-английски.
 */
export type CommitPushWire = {
  outcome: 'pushed' | 'committed' | 'failed'
  stage: string
  message: string
  details: string
}
