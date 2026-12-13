/**
 * Действия с файлами и папками проекта из дерева (как в WebStorm и Finder): создать,
 * переименовать, перенести, дублировать, убрать в корзину, вставить из системного буфера и
 * отменить любое из них (ADR 0043, 0189). Пути - от корня проекта через «/».
 */

/**
 * Почему действие не вышло - словами окна (en.json fileTree.errors). unsaved - у файла в
 * редакторе несохранённое с конфликтом: его решает человек до переноса. empty - в буфере нет ни
 * файлов, ни картинки. notInTrash - в корзине этого уже нет (её очистили, вернули руками) или
 * система не сказала, куда положила. trashLocked - macOS не пустил в Корзину ни IDE, ни Finder.
 * expired - отменять нечего: шаг забыт (перезапуск IDE). tooLarge - файл без пути, брошенный мышью,
 * больше потолка DROPPED_BYTES_MAX.
 */
export type FileOpCode =
  | 'exists'
  | 'invalidName'
  | 'missing'
  | 'intoItself'
  | 'failed'
  | 'unsaved'
  | 'empty'
  | 'notInTrash'
  | 'trashLocked'
  | 'expired'
  | 'tooLarge'

/** Отказ с причиной. */
export type FileOpFailure = { ok: false; code: FileOpCode }

/** Что вышло у действия над одним местом. */
export type FileOpOutcome = { ok: true; path: string } | FileOpFailure

/** Перенос: откуда и куда. Переименование - перенос в той же папке. */
export type FileMove = { from: string; to: string }

/** Что действие сделало с проектом: окно ведёт следом вкладки, раскрытые папки и выделение. */
export type FileOpsEffect = {
  /** Перенесённое внутри проекта. */
  moved: FileMove[]
  /** Появилось: создано, скопировано, вставлено, возвращено из корзины. */
  added: string[]
  /** Ушло: в корзину или вынесено из проекта. */
  removed: string[]
}

/**
 * Итог действия над набором: что вышло, сколько не вышло (code - первая причина) и ключ отмены
 * (files:revert; null - отменять нечего). references - сколько ссылок переписал перенос и
 * сколько файлов он пропустил: они поменялись между поиском и записью. Не вышло ничего - отказ.
 */
export type FileOpsOutcome =
  | {
      ok: true
      effect: FileOpsEffect
      undo: string | null
      failed: number
      code: FileOpCode | null
      references: { count: number; files: number; skipped: number }
    }
  | FileOpFailure

/** Файл со ссылками на переносимое и сколько их в нём. */
export type ReferenceFile = { path: string; count: number }

/**
 * Ссылки на переносимое в коде, стилях и Markdown проекта: импорты, require, @use, ссылки
 * Markdown и src/href. truncated - файлов в проекте больше предела списка: искали не везде.
 */
export type ReferencePlan = { files: ReferenceFile[]; total: number; truncated: boolean }

export type EntryKind = 'file' | 'directory'

/**
 * Брошенное в дерево мышью: файл или папка с диска (Finder, Проводник, строка этого же дерева с
 * ⌥) - абсолютным путём; файл без пути (картинка из браузера) - именем и байтами.
 */
/**
 * Потолок файла без пути, брошенного мышью (картинка из браузера): его байты едут через IPC
 * целиком. Файл с диска приходит путём и копируется главным процессом без потолка.
 */
export const DROPPED_BYTES_MAX = 256 * 1024 * 1024

export type DroppedItem =
  { kind: 'path'; path: string } | { kind: 'bytes'; name: string; bytes: Uint8Array }

/** Как файлы легли в системный буфер: копией или вырезанными (вставка перенесёт). */
export type ClipboardMode = 'copy' | 'cut'

/**
 * Что лежит в системном буфере для вставки в дерево: файлы (путь от корня, если они из этого
 * проекта, иначе null), картинка без файла и пометка «вырезано» (деревом IDE или Проводником).
 */
export type FileClipboard = { files: (string | null)[]; image: boolean; cut: boolean }
