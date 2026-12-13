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
import { ROOT_ITEM } from './FileTreeView.constants'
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
    const file = { path: 'src/a.ts', isDirectory: false }

    expect(topmost(['src', 'src/a.ts', 'srcx', 'lib/b.ts'])).toEqual(['src', 'srcx', 'lib/b.ts'])
    expect(targetOf(['src', 'src/a.ts', 'lib'], file)).toEqual({ at: file, paths: ['src', 'lib'] })
    expect(targetOf(['lib'], file)).toEqual({ at: file, paths: ['src/a.ts'] })
    expect(targetOf(['lib'], null)).toEqual({ at: ROOT_ITEM, paths: [] })
    expect(rangeOf(['a', 'b', 'c', 'd'], 'c', 'a')).toEqual(['a', 'b', 'c'])
    expect(rangeOf(['a', 'b'], null, 'b')).toEqual(['b'])
    expect(rangeOf(['a', 'b'], 'a', 'gone')).toEqual([])
  })

  it('убрали строки - фокус на следующей за ними, а в конце - на предыдущей', () => {
    const rows = ['src', 'src/a.ts', 'src/ui', 'src/ui/b.ts', 'README.md']

    expect(survivorOf(rows, ['src/ui'])).toBe('README.md')
    expect(survivorOf(rows, ['README.md'])).toBe('src/ui/b.ts')
    expect(survivorOf(rows, ['src', 'README.md'])).toBeNull()
    expect(survivorOf(rows, ['gone.ts'])).toBeNull()
  })

  it('создать - и у файла (в его папке); корень не вырезают и не удаляют; имя - у одного', () => {
    const file = { at: { path: 'src/a.ts', isDirectory: false }, paths: ['src/a.ts'] }
    const root = { at: ROOT_ITEM, paths: [] }
    const many = { at: { path: 'src', isDirectory: true }, paths: ['src', 'lib'] }

    expect(allows('newFile', file)).toBe(true)
    expect(allows('newFile', root)).toBe(true)
    expect(allows('rename', root)).toBe(false)
    expect(allows('trash', file)).toBe(true)
    expect(allows('trash', root)).toBe(false)
    expect(allows('duplicate', root)).toBe(false)
    expect(allows('paste', root)).toBe(true)
    expect(allows('reveal', root)).toBe(true)
    expect(allows('rename', many)).toBe(false)
    expect(allows('history', many)).toBe(false)
    expect(allows('newFolder', many)).toBe(true)
    expect(allows('copy', many)).toBe(true)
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
    expect(directoryOf({ path: 'src/a.ts', isDirectory: false })).toBe('src')
    expect(directoryOf({ path: 'src', isDirectory: true })).toBe('src')
    expect(renamedPath('src/a.ts', 'b.ts')).toBe('src/b.ts')
    expect(renamedPath('a.ts', 'b.ts')).toBe('b.ts')
    expect(stemLength('Button.module.scss', false)).toBe('Button.module'.length)
    expect(stemLength('.env', false)).toBe(4)
    expect(stemLength('my.folder', true)).toBe(9)
  })

  it('бросок: в папку под курсором, у файла - в его папку, мимо строк - в корень; чужое - мимо', () => {
    expect(dropDirectoryOf({ path: 'src/ui', isDirectory: true })).toBe('src/ui')
    expect(dropDirectoryOf({ path: 'src/a.ts', isDirectory: false })).toBe('src')
    expect(dropDirectoryOf(null)).toBe('')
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
      'lib',
    ])
    expect(withoutExpanded(['src', 'src/ui', 'srcx'], 'src')).toEqual(['srcx'])
  })
})
