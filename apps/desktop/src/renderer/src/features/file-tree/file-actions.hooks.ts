import { useTranslation } from 'react-i18next'

import type {
  FileMove,
  EntryKind,
  FileOpCode,
  DroppedItem,
  ClipboardMode,
  FileOpsOutcome,
} from '@shared/file-ops'
import { useMutation } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { joinRoot, isInsideAny } from '../../lib/path.utils'
import { useActionNoticeStore } from '../../state/action-notice.store'
import { editorDocuments } from '../../state/editor-documents'
import { useSelectionStore } from '../../state/selection.store'
import { useFavoriteMarks } from './favorites.queries'
import { applyEffect } from './file-effects'
import { shortfallNotice } from './file-notices.utils'
import { useFileTreeStore } from './file-tree.store'
import type { MoveLabel, TreePlace } from './file-tree.types'
import { useTreeUndoStore } from './tree-undo.store'

type MoveRequest = { moves: FileMove[]; update: boolean; label: MoveLabel }

/**
 * Действия дерева над главным процессом (files:*, ADR 0043, 0189): после ответа - окно следом
 * (applyEffect), шаг - в историю отмены. Удача молчит, в углу окна - только то, что не вышло
 * (ADR 0220). Папки перечитает событие диска. Отказ создания и переноса - в ответе: окно с полем
 * имени показывает его у поля. Исключение главного процесса - в углу окна, кнопки диалога снова
 * доступны.
 */
export const useFileActions = (place: TreePlace) => {
  const { t } = useTranslation()
  const show = useActionNoticeStore((state) => state.show)
  const projectId = place.id
  const marks = useFavoriteMarks(projectId)
  const fail = (code: FileOpCode) => show({ tone: 'danger', title: t(`fileTree.errors.${code}`) })
  const failed = () => fail('failed')

  /** Пропущенное и устаревшие ссылки в угол; всё вышло - тишина. */
  const reportShortfall = (outcome: Extract<FileOpsOutcome, { ok: true }>) => {
    const notice = shortfallNotice(t, outcome)

    if (notice) show(notice)
  }

  /** Вышло - окно следом и шаг в историю; не вышло - причину в угол (quiet - нет). */
  const settle = (outcome: FileOpsOutcome, { quiet = false, expand = false } = {}) => {
    if (!outcome.ok) return quiet ? undefined : fail(outcome.code)

    applyEffect(place, outcome.effect, { expand, marks: marks() })

    if (outcome.undo) useTreeUndoStore.getState().record(projectId, outcome.undo)

    reportShortfall(outcome)
  }

  const create = useMutation({
    mutationFn: ({ parent, name, kind }: { parent: string; name: string; kind: EntryKind }) =>
      invoke('files:create', { projectId, parent, name, kind }),
    onSuccess: (outcome, { kind }) => {
      if (!outcome.ok) return

      // Новый файл - сразу открыт вкладкой; новая папка - раскрыта.
      settle(outcome, { expand: kind === 'directory' })

      const [path] = outcome.effect.added

      if (path !== undefined && kind === 'file') {
        useSelectionStore.getState().selectFile(projectId, path)
      }
    },
    onError: failed,
  })

  const move = useMutation({
    // Несохранённое - сначала на диск: закрытый документ старого места иначе вернул бы файл.
    mutationFn: async ({ moves, update }: MoveRequest): Promise<FileOpsOutcome> => {
      // Файл с конфликтом в редакторе (его правил и агент): сохранение его пропускает, а
      // закрытая вкладка старого места вернула бы файл рядом с перенесённым. Сначала - решить.
      const held = useSelectionStore.getState().heldByProject[projectId] ?? []
      const froms = moves.map(({ from }) => from)

      if (held.some((path) => isInsideAny(path, froms))) return { ok: false, code: 'unsaved' }

      await editorDocuments()?.saveAll()

      return invoke('files:move', { projectId, moves, updateReferences: update })
    },
    // Отказ показывает окно переноса у себя. Вставленное вырезанное - прочь из буфера: на старом
    // месте его больше нет, и вторая вставка лишь сказала бы «нет на диске».
    onSuccess: (outcome, { moves, label }) => {
      settle(outcome, { quiet: true })

      if (!outcome.ok || label !== 'paste') return

      useFileTreeStore.getState().setCut(null)
      void invoke('files:releaseClipboard', {
        projectId,
        paths: moves.map(({ from }) => from),
      }).catch(() => undefined)
    },
    onError: failed,
  })

  const duplicate = useMutation({
    mutationFn: (paths: string[]) => invoke('files:duplicate', { projectId, paths }),
    onSuccess: (outcome) => settle(outcome),
    onError: failed,
  })

  const trash = useMutation({
    mutationFn: (paths: string[]) => invoke('files:trash', { projectId, paths }),
    onSuccess: (outcome) => settle(outcome),
    onError: failed,
  })

  const paste = useMutation({
    mutationFn: async (toDirectory: string) => {
      await editorDocuments()?.saveAll()

      return invoke('files:paste', { projectId, toDirectory })
    },
    onSuccess: (outcome) => {
      // Вырезанное вставлено - бледность строк больше не нужна.
      if (outcome.ok) useFileTreeStore.getState().setCut(null)

      settle(outcome)
    },
    onError: failed,
  })

  /** Брошенное мышью - копией в папку: файлы Finder и Проводника, строки дерева с ⌥, картинки. */
  const importFiles = useMutation({
    mutationFn: ({ toDirectory, items }: { toDirectory: string; items: DroppedItem[] }) =>
      invoke('files:import', { projectId, toDirectory, items }),
    onSuccess: (outcome) => settle(outcome),
    onError: failed,
  })

  /** Файлы - в системный буфер: Finder, Проводник, чат и само дерево их вставят. */
  const toClipboard = async (paths: string[], mode: ClipboardMode) => {
    try {
      const outcome = await invoke('files:toClipboard', { projectId, paths, mode })

      if (!outcome.ok) return fail(outcome.code)

      useFileTreeStore.getState().setCut(mode === 'cut' ? { projectId, paths } : null)
    } catch {
      failed()
    }
  }

  /**
   * Полные пути от корня системы - в буфер обмена, по строке на путь. Удача молчит, как у вкладки
   * и списка изменений: результат виден при вставке. В угол - только отказ буфера.
   */
  const copyPath = (paths: readonly string[]) =>
    navigator.clipboard
      .writeText(paths.map((path) => joinRoot(place.rootPath, path)).join('\n'))
      .catch(failed)

  /**
   * ⌘Z и ⇧⌘Z: шаг истории - в журнал главного процесса, его ответ - на другую сторону истории.
   * Пока идёт одна отмена, вторая ждёт своего нажатия, а не отменяет то же самое дважды.
   */
  const revert = async (direction: 'undo' | 'redo') => {
    const history = useTreeUndoStore.getState()

    if (history.busy) return

    const token = history.take(projectId, direction === 'undo' ? 'done' : 'undone')

    if (!token) return

    history.setBusy(true)

    try {
      await editorDocuments()?.saveAll()

      const outcome = await invoke('files:revert', { projectId, token })

      if (!outcome.ok) return fail(outcome.code)

      applyEffect(place, outcome.effect, { marks: marks() })

      if (outcome.undo)
        history.put(projectId, direction === 'undo' ? 'undone' : 'done', outcome.undo)

      reportShortfall(outcome)
    } catch {
      failed()
    } finally {
      history.setBusy(false)
    }
  }

  return {
    create,
    move,
    duplicate,
    trash,
    paste,
    importFiles,
    toClipboard,
    copyPath,
    revert,
    fail,
  }
}
