import { useRef, useState, useEffect } from 'react'
import type { DragEvent, KeyboardEvent, ClipboardEvent } from 'react'
import { useTranslation } from 'react-i18next'

import type { TrackerDue } from '@shared/tracker'
import { COMMENT_LIMITS } from '@shared/tracker-comments'
import type { TrackerAuthor } from '@shared/tracker-comments'
import type { TrackerStaged } from '@shared/ipc/tracker.contract'

import { useTrackerActions } from '../tracker.actions'
import { useTrackerStore } from '../tracker.store'
import { base64Of } from '../../../lib/base64.utils'
import { momentLabel } from '../../../lib/dates.utils'
import { invoke, pathForFile } from '../../../lib/ipc'
import { useNow } from '../../../lib/now.hooks'
import { carriesFiles, readProjectPaths } from '../../../lib/project-drag'
import { PROVIDER_LABEL_KEYS } from '../../../lib/provider-panels.constants'
import { useClockFormat } from '../../../state/ide-prefs.queries'
import { useActiveProject } from '../../../state/workspace.queries'
import type { StagedFile, CommentEdit } from './CardComments.types'
import { pastedName, authorProvider, projectFilePaths } from './CardComments.utils'

/**
 * Правки лога карточки (ADR 0236): новый комментарий, правка текста и файлов, удаление - с
 * «Undo», как у карточки. Ответ - удалась ли правка; отказ показывает уведомление трекера.
 */
export const useCommentActions = (cardId: string) => {
  const { apply } = useTrackerActions()

  return {
    create: (text: string, fileIds: string[], open: boolean, due: TrackerDue | null) =>
      apply({ kind: 'comment.create', cardId, text, fileIds, open, ...(open && { due }) }),
    update: (id: string, edit: CommentEdit) => apply({ kind: 'comment.update', id, ...edit }),
    remove: (id: string) => apply({ kind: 'comment.delete', id }),
    resolve: (id: string, text: string) => apply({ kind: 'comment.resolve', id, text }),
    reopen: (id: string) => apply({ kind: 'comment.reopen', id }),
    setOpen: (id: string, open: boolean) => apply({ kind: 'comment.update', id, open }),
  }
}

/**
 * Файлы нового комментария: кладутся в папку трекера сразу, как их выбрали, вставили (скриншот
 * из буфера - байтами, файл из Finder - путём) или бросили в поле, а уходят id-шниками вместе с
 * текстом: копия мегабайт не держит отправку. Сверх места в комментарии ничего не копируется;
 * убранный крестиком и не отправленный (поле закрыли) файл убирается и с диска.
 */
const useStagedFiles = () => {
  const [files, setFiles] = useState<StagedFile[]>([])
  const [adding, setAdding] = useState(0)
  const fail = useTrackerStore((state) => state.fail)
  const project = useActiveProject()
  const unsent = useRef<StagedFile[]>([])
  const room = COMMENT_LIMITS.files - files.length
  const discard = (ids: string[]) => {
    if (ids.length > 0) void invoke('tracker:discardStaged', { ids }).catch(() => undefined)
  }
  const keep = (staged: readonly StagedFile[], refused: number) => {
    setFiles((current) => {
      const next = [...current, ...staged]

      // Два броска разом могли вместе перерасти место: лишнее - прочь и с диска.
      discard(next.slice(COMMENT_LIMITS.files).map((one) => one.id))

      return next.slice(0, COMMENT_LIMITS.files)
    })
    if (refused > 0) fail('badFile')
  }
  const track = async (work: () => Promise<void>) => {
    setAdding((count) => count + 1)

    try {
      await work()
    } catch {
      fail('badFile')
    } finally {
      setAdding((count) => count - 1)
    }
  }
  const add = (list: readonly File[], extra: readonly string[] = []) =>
    track(async () => {
      const paths = list.map((file) => pathForFile(file))
      const found = [...paths.filter(Boolean), ...extra]
      const loose = list.filter((_, index) => !paths[index])
      const taken = found.slice(0, Math.max(0, room))
      const pasted = loose.slice(0, Math.max(0, room - taken.length))
      let refused = found.length - taken.length + loose.length - pasted.length
      const staged: TrackerStaged =
        taken.length > 0
          ? await invoke('tracker:stagePaths', { paths: taken })
          : { files: [], refused: 0 }

      refused += staged.refused

      // Скриншот из буфера и картинка со страницы пути не имеют - едут байтами.
      for (const file of pasted) {
        const one = await invoke('tracker:stagePasted', {
          name: pastedName(file),
          data: await base64Of(file),
        })

        if (one) staged.files.push(one)
        else refused += 1
      }

      keep(staged.files, refused)
    })

  useEffect(() => {
    unsent.current = files
  }, [files])
  useEffect(() => () => discard(unsent.current.map((one) => one.id)), [])

  return {
    files,
    adding: adding > 0,
    add,
    /** Из дерева файлов IDE приходят пути от корня проекта, из Finder - файлы с путями. */
    drop: (transfer: DataTransfer) =>
      add(
        Array.from(transfer.files),
        project ? projectFilePaths(project.rootPath, readProjectPaths(transfer)) : [],
      ),
    pick: () =>
      track(async () => {
        const staged = await invoke('tracker:pickFiles', { max: Math.max(0, room) })

        keep(staged.files, staged.refused)
      }),
    remove: (id: string) => {
      setFiles((current) => current.filter((one) => one.id !== id))
      discard([id])
    },
    /** Файлы ушли с комментарием: они больше не «положенные», убирать их нельзя. */
    sent: () => {
      unsent.current = []
      setFiles([])
    },
  }
}

/**
 * Поле нового комментария: текст, файлы, пункт со сроком (ADR 0237) и отправка; ⌘Enter
 * отправляет. После отправки поле снова - запись лога: пункт - осознанный выбор на каждый раз.
 */
export const useComposer = (cardId: string) => {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [due, setDue] = useState<TrackerDue | null>(null)
  const [sending, setSending] = useState(false)
  const [dropping, setDropping] = useState(false)
  const staged = useStagedFiles()
  const { create } = useCommentActions(cardId)
  const canSend = (text.trim() !== '' || staged.files.length > 0) && !staged.adding && !sending
  const handleSend = async () => {
    if (!canSend) return

    setSending(true)

    const { ok } = await create(
      text,
      staged.files.map((one) => one.id),
      open,
      due,
    )

    setSending(false)

    if (!ok) return

    setText('')
    setOpen(false)
    setDue(null)
    staged.sent()
  }

  return {
    text,
    open,
    due,
    setOpen,
    setDue,
    files: staged.files,
    adding: staged.adding,
    sending,
    dropping,
    canSend,
    setText,
    handlePick: () => void staged.pick(),
    handlePaste: (event: ClipboardEvent) => {
      const list = Array.from(event.clipboardData.files)

      if (list.length === 0) return

      event.preventDefault()
      void staged.add(list)
    },
    handleDragOver: (event: DragEvent) => {
      if (!carriesFiles(event.dataTransfer)) return

      event.preventDefault()
      setDropping(true)
    },
    handleDragLeave: () => setDropping(false),
    handleDrop: (event: DragEvent) => {
      setDropping(false)

      if (!carriesFiles(event.dataTransfer)) return

      event.preventDefault()
      void staged.drop(event.dataTransfer)
    },
    handleRemove: staged.remove,
    handleSend: () => void handleSend(),
    handleKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        void handleSend()
      }
    },
  }
}

/**
 * Подписи лога: кто (ты, провайдер и откуда агент - задание, сценарий, вкладка) и когда - словами
 * окна, временем в формате часов IDE.
 */
export const useCommentWords = () => {
  const { t } = useTranslation()
  const now = useNow(true, 60_000)
  const clockFormat = useClockFormat()
  const near = {
    today: t('inbox.nearDays.today'),
    tomorrow: t('inbox.nearDays.tomorrow'),
    yesterday: t('inbox.nearDays.yesterday'),
  }

  return {
    author: (author: TrackerAuthor): string => {
      if (author.kind === 'person') return t('tracker.comments.you')

      const provider = authorProvider(author)
      const name = provider ? t(PROVIDER_LABEL_KEYS[provider]) : t('tracker.comments.ai')

      return author.via ? `${name} · ${author.via.title}` : name
    },
    moment: (ms: number) => momentLabel(ms, now, near, clockFormat),
  }
}
