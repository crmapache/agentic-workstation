import type {
  FileMove,
  EntryKind,
  DroppedItem,
  ClipboardMode,
  FileClipboard,
  FileOpOutcome,
  ReferencePlan,
  FileOpsOutcome,
} from '../file-ops'

type ProjectRequest = { projectId: string }

/**
 * Часть контракта (contract.ts) про действия с файлами проекта из дерева. Отдельным файлом по
 * области; в InvokeContract и INVOKE_CHANNELS входит целиком (.claude/rules/ipc-contract.md).
 * Дерево перечитает папки само - по событию диска fs:changed. Изменяющие действия отвечают
 * ключом отмены (ADR 0189).
 */
export type FileOpsInvokeContract = {
  /** Новый файл или папка в папке parent; имя может нести подпапки («ui/Button.tsx»). */
  'files:create': {
    request: ProjectRequest & { parent: string; name: string; kind: EntryKind }
    response: FileOpsOutcome
  }
  /** Сколько и где ссылок на то, что переносят, - до переноса: окно спрашивает человека. */
  'files:references': {
    request: ProjectRequest & { moves: FileMove[] }
    response: ReferencePlan
  }
  /** Перенос или переименование набора; с updateReferences - и правка ссылок в файлах проекта. */
  'files:move': {
    request: ProjectRequest & { moves: FileMove[]; updateReferences: boolean }
    response: FileOpsOutcome
  }
  /** Копии рядом с оригиналами; занятое имя - «имя copy», «имя copy 2», как в Finder. */
  'files:duplicate': { request: ProjectRequest & { paths: string[] }; response: FileOpsOutcome }
  /** В корзину системы, а не насовсем: ошибку можно вернуть отменой или из Finder. */
  'files:trash': { request: ProjectRequest & { paths: string[] }; response: FileOpsOutcome }
  /**
   * Вставка из системного буфера в папку toDirectory: файлы (Finder, Проводник, дерево) -
   * копией, вырезанные - переносом; без файлов - картинка файлом image.png.
   */
  'files:paste': {
    request: ProjectRequest & { toDirectory: string }
    response: FileOpsOutcome
  }
  /**
   * Брошенное мышью в папку toDirectory - копией: файлы и папки Finder и Проводника, строки этого
   * же дерева с ⌥, файлы без пути байтами. Источник не трогается.
   */
  'files:import': {
    request: ProjectRequest & { toDirectory: string; items: DroppedItem[] }
    response: FileOpsOutcome
  }
  /** Что лежит в системном буфере - до вставки: окно решает, нужен ли перенос со ссылками. */
  'files:clipboard': { request: ProjectRequest; response: FileClipboard }
  /** Файлы проекта - в системный буфер копией или вырезанными. */
  'files:toClipboard': {
    request: ProjectRequest & { paths: string[]; mode: ClipboardMode }
    response: FileOpOutcome
  }
  /** Вырезанное перенесли - убрать его из буфера, если оно всё ещё там. */
  'files:releaseClipboard': { request: ProjectRequest & { paths: string[] }; response: void }
  /** Отменить действие по ключу; ответ несёт ключ, которым отменяется сама отмена (повтор). */
  'files:revert': { request: ProjectRequest & { token: string }; response: FileOpsOutcome }
  /**
   * Показать в Finder (на Windows - в Проводнике) с выделенным; корень ('') - сама папка проекта.
   * Ничего не меняет: путь лишь проверяется, что он в проекте и есть на диске.
   */
  'files:reveal': { request: ProjectRequest & { path: string }; response: FileOpOutcome }
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const FILE_OPS_CHANNELS = {
  'files:create': true,
  'files:references': true,
  'files:move': true,
  'files:duplicate': true,
  'files:trash': true,
  'files:paste': true,
  'files:import': true,
  'files:clipboard': true,
  'files:toClipboard': true,
  'files:releaseClipboard': true,
  'files:revert': true,
  'files:reveal': true,
} satisfies Record<keyof FileOpsInvokeContract, true>
