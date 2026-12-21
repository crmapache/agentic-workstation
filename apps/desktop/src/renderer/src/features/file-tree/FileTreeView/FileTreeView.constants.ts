import {
  Copy,
  Star,
  Trash2,
  History,
  StarOff,
  CopyPlus,
  FilePlus,
  Scissors,
  FolderOpen,
  FolderPlus,
  PencilLine,
  ClipboardCopy,
  ClipboardPaste,
} from 'lucide-react'

import type { TreeTarget } from '../file-tree.types'
import type { CommandLook, TreeCommand } from './FileTreeView.types'

/**
 * Пункт меню дерева: иконка и подсказка клавиши - те же, что ловит дерево (treeShortcut). На
 * Windows клавиши свои, как в Проводнике: Delete - в корзину, дублирования клавишей там нет
 * (Ctrl+D в Проводнике - удалить).
 */
export const COMMAND_LOOK: Record<TreeCommand, CommandLook> = {
  newFile: { icon: FilePlus, keys: '⌘N' },
  newFolder: { icon: FolderPlus, keys: '⇧⌘N' },
  cut: { icon: Scissors, keys: '⌘X' },
  copy: { icon: Copy, keys: '⌘C' },
  paste: { icon: ClipboardPaste, keys: '⌘V' },
  duplicate: { icon: CopyPlus, keys: '⌘D', windowsKeys: null },
  copyPath: { icon: ClipboardCopy, keys: '⌥⌘C' },
  reveal: { icon: FolderOpen, keys: '⌥⌘R' },
  rename: { icon: PencilLine, keys: '⇧F6', windowsKeys: 'F2' },
  trash: { icon: Trash2, keys: '⌘⌫', windowsKeys: '⌦' },
  history: { icon: History },
  favorite: { icon: Star },
  unfavorite: { icon: StarOff },
}

/**
 * Группы меню через линию. «Создать» у файла - рядом с ним, в его папке, как в WebStorm и Finder.
 * У корня проекта нет вырезать, копировать, дублировать, переименовать и корзины - это сам
 * проект; путь и Finder у него есть. Из пары избранного видна одна: отметить или снять. Локальная история - последней, как в WebStorm: у файла -
 * его версии, у папки и корня - всё внутри.
 */
export const MENU_GROUPS: readonly (readonly TreeCommand[])[] = [
  ['newFile', 'newFolder'],
  ['cut', 'copy', 'paste', 'duplicate'],
  ['copyPath', 'reveal', 'favorite', 'unfavorite'],
  ['rename', 'trash'],
  ['history'],
]

/** Над выделенным набором: у корня набора нет, это сам проект. */
export const ON_SELECTION: ReadonlySet<TreeCommand> = new Set([
  'cut',
  'copy',
  'duplicate',
  'trash',
  'favorite',
  'unfavorite',
])

/** У файла ложатся рядом с ним, в его папку. */
export const BESIDE_FILE: ReadonlySet<TreeCommand> = new Set(['newFile', 'newFolder', 'paste'])

/** Только над одним местом: имя и история у набора не общие. */
export const SINGLE_ONLY: ReadonlySet<TreeCommand> = new Set(['rename', 'history'])

/** Корень проекта - пустое место под строками. */
export const ROOT_TARGET: TreeTarget = {
  at: { row: '', path: '', isDirectory: true },
  paths: [],
  picked: [],
}

/** Сколько держать перетаскиваемое над свёрнутой папкой, чтобы она раскрылась, как в Finder. */
export const SPRING_OPEN_MS = 700

/** Пауза после набора имени перед поиском ссылок: не искать на каждую букву. */
export const REFERENCES_DELAY_MS = 300
