import { it, expect, describe } from 'vitest'

import {
  rangeOf,
  topmost,
  dropKindOf,
  survivorOf,
  movedExpanded,
  withoutExpanded,
  droppedTreePaths,
} from '../file-tree.utils'
import { favoriteRow, isRowInside } from '../tree-rows.utils'
import { ROOT_TARGET } from './FileTreeView.constants'
import {
  allows,
  targetOf,
  treeStep,
  stepIndex,
  stemLength,
  commandKeys,
  directoryOf,
  pastedMoves,
  renamedPath,
  commandLabel,
  trashNoteKey,
  treeShortcut,
  dropDirectoryOf,
} from './FileTreeView.utils'

const key = (
  key: string,
  mods: Partial<Record<'metaKey' | 'altKey' | 'shiftKey' | 'ctrlKey', boolean>> = {},
  code = '',
) => ({
  key,
  code,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ctrlKey: false,
  ...mods,
})

/** Строка дерева проекта: её адрес - сам путь. */
const itemAt = (path: string, isDirectory: boolean) => ({ row: path, path, isDirectory })

/** Отмеченное избранным: строка верхнего уровня вида Favorites. */
const favoriteAt = (path: string, isDirectory: boolean) => ({
  row: favoriteRow(path),
  path,
  isDirectory,
})

const unmarked = () => false

describe('дерево файлов: действия', () => {
  it('клавиши мака - как в Finder и WebStorm', () => {
    const mac = (...args: Parameters<typeof key>) => treeShortcut(key(...args), true)

    expect(mac('c', { metaKey: true }, 'KeyC')).toBe('copy')
    expect(mac('ç', { metaKey: true, altKey: true }, 'KeyC')).toBe('copyPath')
    expect(mac('®', { metaKey: true, altKey: true }, 'KeyR')).toBe('reveal')
    expect(mac('r', { metaKey: true }, 'KeyR')).toBeNull()
    expect(mac('x', { metaKey: true }, 'KeyX')).toBe('cut')
    expect(mac('v', { metaKey: true }, 'KeyV')).toBe('paste')
    expect(mac('d', { metaKey: true }, 'KeyD')).toBe('duplicate')
    expect(mac('n', { metaKey: true }, 'KeyN')).toBe('newFile')
    expect(mac('n', { metaKey: true, shiftKey: true }, 'KeyN')).toBe('newFolder')
    expect(mac('z', { metaKey: true }, 'KeyZ')).toBe('undo')
    expect(mac('z', { metaKey: true, shiftKey: true }, 'KeyZ')).toBe('redo')
    expect(mac('y', { metaKey: true }, 'KeyY')).toBeNull()
    expect(mac('a', { metaKey: true }, 'KeyA')).toBe('selectAll')
    expect(mac('Escape')).toBe('deselect')
    expect(mac('F6', { shiftKey: true })).toBe('rename')
    expect(mac('F2')).toBe('rename')
    expect(mac('Backspace', { metaKey: true })).toBe('trash')
    expect(mac('Backspace')).toBeNull()
    expect(mac('c', { ctrlKey: true }, 'KeyC')).toBeNull()
  })

  it('клавиши Windows - как в Проводнике: Ctrl+D и Delete в корзину, Ctrl+Y - повтор', () => {
    // Нажатие уже в записи мака (withMacKeys): Ctrl Windows здесь - metaKey.
    const win = (...args: Parameters<typeof key>) => treeShortcut(key(...args), false)

    expect(win('d', { metaKey: true }, 'KeyD')).toBe('trash')
    expect(win('Delete')).toBe('trash')
    expect(win('Delete', { shiftKey: true })).toBe('trash')
    expect(win('y', { metaKey: true }, 'KeyY')).toBe('redo')
    expect(win('n', { metaKey: true, shiftKey: true }, 'KeyN')).toBe('newFolder')
    expect(win('F2')).toBe('rename')
    expect(commandKeys('duplicate', false)).toBeUndefined()
    expect(commandKeys('trash', false)).toBe('⌦')
    expect(commandKeys('rename', false)).toBe('F2')
    expect(commandKeys('copy', false)).toBe('⌘C')
    expect(commandKeys('trash', true)).toBe('⌘⌫')
  })

  it('стрелки, Home и End - ход по строкам; ⇧ растягивает, с ⌘ - не ход дерева', () => {
    expect(treeStep(key('ArrowDown'))).toEqual({ to: 'down', extend: false })
    expect(treeStep(key('ArrowUp', { shiftKey: true }))).toEqual({ to: 'up', extend: true })
    expect(treeStep(key('ArrowRight', { shiftKey: true }))).toEqual({ to: 'right', extend: false })
    expect(treeStep(key('End'))).toEqual({ to: 'end', extend: false })
    expect(treeStep(key('ArrowDown', { metaKey: true }))).toBeNull()
    expect(treeStep(key('a'))).toBeNull()

    const rows = ['src', 'src/a.ts', 'src/ui', 'README.md']

    expect(stepIndex('down', -1, rows)).toBe(0)
    expect(stepIndex('down', 3, rows)).toBe(3)
    expect(stepIndex('up', 0, rows)).toBe(0)
    expect(stepIndex('right', 0, rows)).toBe(1)
    expect(stepIndex('right', 2, rows)).toBeNull()
    expect(stepIndex('left', 2, rows)).toBe(0)
    expect(stepIndex('left', 0, rows)).toBeNull()
    expect(stepIndex('end', -1, [])).toBe(-1)
  })

  it('над чем действие: набор, если строка в нём, иначе она сама; вложенное - с папкой', () => {
    const file = itemAt('src/a.ts', false)

    expect(topmost(['src', 'src/a.ts', 'srcx', 'lib/b.ts'])).toEqual(['src', 'srcx', 'lib/b.ts'])
    expect(targetOf(['src', 'src/a.ts', 'lib'], file)).toEqual({
      at: file,
      paths: ['src', 'lib'],
      picked: ['src', 'src/a.ts', 'lib'],
    })
    expect(targetOf(['lib'], file)).toEqual({
      at: file,
      paths: ['src/a.ts'],
      picked: ['src/a.ts'],
    })
    expect(targetOf(['lib'], null)).toEqual(ROOT_TARGET)
    expect(rangeOf(['a', 'b', 'c', 'd'], 'c', 'a')).toEqual(['a', 'b', 'c'])
    expect(rangeOf(['a', 'b'], null, 'b')).toEqual(['b'])
    expect(rangeOf(['a', 'b'], 'a', 'gone')).toEqual([])
  })

  it('убрали строки - фокус на следующей за ними, а в конце - на предыдущей', () => {
    const rows = ['src', 'src/a.ts', 'src/ui', 'src/ui/b.ts', 'README.md']

    const beside = (removed: string[]) => survivorOf(rows, (row) => isRowInside(row, removed))

    expect(beside(['src/ui'])).toBe('README.md')
    expect(beside(['README.md'])).toBe('src/ui/b.ts')
    expect(beside(['src', 'README.md'])).toBeNull()
    expect(beside(['gone.ts'])).toBeNull()
  })

  it('создать - и у файла (в его папке); корень не вырезают и не удаляют; имя - у одного', () => {
    const file = targetOf([], itemAt('src/a.ts', false))
    const root = ROOT_TARGET
    const many = targetOf(['src', 'lib'], itemAt('src', true))

    expect(allows('newFile', file, unmarked)).toBe(true)
    expect(allows('newFile', root, unmarked)).toBe(true)
    expect(allows('rename', root, unmarked)).toBe(false)
    expect(allows('trash', file, unmarked)).toBe(true)
    expect(allows('trash', root, unmarked)).toBe(false)
    expect(allows('duplicate', root, unmarked)).toBe(false)
    expect(allows('paste', root, unmarked)).toBe(true)
    expect(allows('reveal', root, unmarked)).toBe(true)
    expect(allows('rename', many, unmarked)).toBe(false)
    expect(allows('history', many, unmarked)).toBe(false)
    expect(allows('newFolder', many, unmarked)).toBe(true)
    expect(allows('copy', many, unmarked)).toBe(true)
  })

  it('избранное: отметить - пока отмечено не всё, снять - когда всё; у корня нет ни того ни другого', () => {
    const many = targetOf(['src', 'src/a.ts'], itemAt('src', true))
    const onlyFolder = (path: string) => path === 'src'

    expect(allows('favorite', many, onlyFolder)).toBe(true)
    expect(allows('unfavorite', many, onlyFolder)).toBe(false)
    expect(allows('favorite', many, () => true)).toBe(false)
    expect(allows('unfavorite', many, () => true)).toBe(true)
    expect(allows('favorite', ROOT_TARGET, unmarked)).toBe(false)
    expect(allows('unfavorite', ROOT_TARGET, unmarked)).toBe(false)
  })

  it('в избранном нет действий, чей итог ляжет мимо него; внутри отмеченной папки - все', () => {
    const file = targetOf([], favoriteAt('src/a.ts', false))
    const folder = targetOf([], favoriteAt('src', true))
    const inside = targetOf([], {
      row: `${favoriteRow('src')}/a.ts`,
      path: 'src/a.ts',
      isDirectory: false,
    })

    expect(file.paths).toEqual(['src/a.ts'])
    expect(allows('newFile', file, unmarked)).toBe(false)
    expect(allows('paste', file, unmarked)).toBe(false)
    expect(allows('duplicate', file, unmarked)).toBe(false)
    expect(allows('rename', file, unmarked)).toBe(true)
    expect(allows('trash', file, unmarked)).toBe(true)
    expect(allows('newFile', folder, unmarked)).toBe(true)
    expect(allows('duplicate', folder, unmarked)).toBe(false)
    expect(allows('duplicate', inside, unmarked)).toBe(true)
    expect(allows('paste', inside, unmarked)).toBe(true)
  })

  it('подписи меню: корзина - словами дерева, Finder - общей подписью IDE', () => {
    expect(commandLabel('copyPath')).toBe('fileTree.menu.copyPath')
    expect(commandLabel('trash')).toBe('fileTree.menu.delete')
    expect(commandLabel('reveal')).toBe('reveal.label')
    expect(trashNoteKey(1, false, true)).toBe('fileTree.trash.fileNote')
    expect(trashNoteKey(1, true, false)).toBe('fileTree.trash.folderNoteWindows')
    expect(trashNoteKey(3, true, true)).toBe('fileTree.trash.manyNote')
  })

  it('вставка у файла - рядом с ним; новое имя - в той же папке; выделено имя без расширения', () => {
    expect(directoryOf(itemAt('src/a.ts', false))).toBe('src')
    expect(directoryOf(itemAt('src', true))).toBe('src')
    expect(renamedPath('src/a.ts', 'b.ts')).toBe('src/b.ts')
    expect(renamedPath('a.ts', 'b.ts')).toBe('b.ts')
    expect(stemLength('Button.module.scss', false)).toBe('Button.module'.length)
    expect(stemLength('.env', false)).toBe(4)
    expect(stemLength('my.folder', true)).toBe(9)
  })

  it('бросок: в папку под курсором, у файла - в его папку, мимо строк - в корень; чужое - мимо', () => {
    expect(dropDirectoryOf(itemAt('src/ui', true), true)).toBe('src/ui')
    expect(dropDirectoryOf(itemAt('src/a.ts', false), true)).toBe('src')
    expect(dropDirectoryOf(null, true)).toBe('')
    expect(dropDirectoryOf(null, false)).toBeNull()
    expect(dropDirectoryOf(favoriteAt('src', true), false)).toBe('src')
    expect(dropDirectoryOf(favoriteAt('src/a.ts', false), false)).toBeNull()
    expect(dropKindOf(['application/x-agentic-workstation-paths', 'text/plain'])).toBe('tree')
    expect(dropKindOf(['Files'])).toBe('files')
    expect(dropKindOf(['text/plain', 'text/html'])).toBeNull()
    expect(droppedTreePaths(['src/', 'src/a.ts', 'README.md'])).toEqual(['src', 'README.md'])
  })

  it('вырезанное - в папку; уже лежащее там - не перенос', () => {
    expect(pastedMoves(['src/a.ts', 'lib/b.ts'], 'lib')).toEqual([
      { from: 'src/a.ts', to: 'lib/a.ts' },
    ])
    expect(pastedMoves(['src/a.ts'], '')).toEqual([{ from: 'src/a.ts', to: 'a.ts' }])
  })

  it('раскрытые папки едут за переносом, убранная - забывается', () => {
    expect(movedExpanded(['src', 'src/ui', 'srcx'], 'src', 'lib/src')).toEqual([
      'lib/src',
      'lib/src/ui',
      'srcx',
    ])
    expect(withoutExpanded(['src', 'src/ui', 'srcx'], 'src')).toEqual(['srcx'])
  })
})
