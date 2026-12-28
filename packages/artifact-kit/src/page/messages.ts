import type { Place, Thread, Message } from '../comments/thread.ts'
import type { PageInfo } from '../draw/page.ts'
import type { ArtifactDoc } from '../schema/document.ts'
import type { Lang, Palette } from '../schema/plain.ts'

/**
 * Договор страницы с тем, кто её показывает. Страница внутри IDE живёт во фрейме со своим адресом
 * (`aw-page://`), до данных окна не дотягивается и просит обо всём сообщениями. Публичной те же
 * данные кладёт в разметку сервер.
 */
export interface PageData {
  key: string
  doc: ArtifactDoc
  info: PageInfo
  threads: Thread[]
  /** Кто смотрит: метка и имя. Гость без имени назовётся в первом комментарии. */
  me: { uid: string; name: string }
  canComment: boolean
}

export interface IdePageData extends PageData {
  lang: Lang
  isCommentsOpen: boolean
}

/** Что человек сделал с комментариями. */
export type CommentAct =
  | { act: 'add'; thread: { id: string; at: Place; message: Message } }
  | { act: 'reply'; threadId: string; message: Message }
  | { act: 'resolve'; threadId: string; resolved: boolean }
  | { act: 'remove-message'; threadId: string; messageId: string }
  | { act: 'remove-thread'; threadId: string }

/** Страница - окну. */
export type FromPage =
  | { aw: 'ready' }
  /** Байтов страницы на этом компьютере ещё нет: окно говорит, чего ждать. */
  | { aw: 'missing' }
  | { aw: 'comment'; call: number; act: CommentAct }
  | { aw: 'to-chat'; threadIds: string[] }
  | { aw: 'seen' }
  | { aw: 'link'; href: string }
  | { aw: 'save-file'; src: string; name: string }

/** Окно - странице. */
export type ToPage =
  | { aw: 'palette'; palette: Palette }
  | { aw: 'threads'; threads: Thread[] }
  | { aw: 'open-comments'; threadId?: string | undefined }
  /** Публичный адрес, по которому гости видят комментарии; null - такого нет. */
  | { aw: 'address'; address: string | null }
  /** Человек ушёл в другой проект: звук и видео замолкают, остальное ждёт на месте. */
  | { aw: 'rest' }
  | { aw: 'done'; call: number; ok: boolean }

/** Адрес файла страницы: одинаков у обоих хозяев, поэтому кит не знает, кто его отдаёт. */
export const fileUrl = (src: string) => `f/${src.replace(/^asset:/, '')}`
