import type { AiWriting } from './ai-writing'
import type { ProviderId } from './providers'
import { DAY_MS } from './time-units'

/**
 * Артефакты (ADR 0278): страницы, которые ИИ делает из разговоров. Главный процесс держит их книгой
 * облака, окно - полку и открытую страницу; саму страницу рисует пакет artifact-kit во фрейме со
 * своим адресом.
 */
export type ArtifactAccess = 'private' | 'public'

/** Строка полки: всё, что нужно, чтобы нарисовать плитку, не открывая страницу. */
export type ArtifactCard = {
  id: string
  title: string
  /** Вид и палитра кита: окно рисует ими обложку, а подписи берёт из локалей. */
  kind: string
  palette: string
  /** Имя проекта, чья это страница; null - её сделали мимо IDE, она в Home. */
  project: string | null
  /** Папки открытых проектов, на чьей полке она стоит (ADR 0282); пусто - проект закрыт или не здесь. */
  projects: string[]
  access: ArtifactAccess
  /** Публичный адрес; null - страница приватная. */
  link: string | null
  /**
   * По ссылке пока прежняя версия: агент поправил страницу, а человек ещё не отпустил правку. files -
   * файлы, которых гости не видели. null - у гостей то же, что здесь.
   */
  behind: { files: string[] } | null
  /** Гости могут комментировать публичную страницу. */
  guests: boolean
  createdAt: number
  changedAt: number
  /** Байты всех версий с файлами. */
  size: number
  /** Открытые ветки комментариев; fresh - есть чужие слова новее последнего просмотра. */
  comments: number
  fresh: boolean
  /** Место аккаунта кончилось: страница пока только на этом компьютере. */
  waiting: boolean
  /** Кусок страницы для обложки - содержание кита. */
  cover: object
  /** Какая версия показана: меняется - фрейм перечитывает страницу. */
  version: string
  /** Когда убрали в корзину (ADR 0285); null - стоит на полке. */
  trashedAt: number | null
}

/** Сколько удалённая страница лежит в корзине, прежде чем сотрётся навсегда. */
export const TRASH_DAYS = 30

/** Когда страница из корзины сотрётся. */
export const erasedAt = (trashedAt: number): number => trashedAt + TRASH_DAYS * DAY_MS

export type ArtifactVersion = {
  id: string
  /** Номер по порядку: старые версии уходят, а номера остаются. */
  number: number
  at: number
  /** Что поменялось, словами агента; пусто - не сказал. */
  note: string
  isShown: boolean
}

/** Просьба «New artifact»: страницу пишет ИИ в фоне (ADR 0213). */
export type ArtifactAsk = {
  wish: string
  palette: string
  /** Папка проекта: его ИИ читает для страницы, и на его полку она встанет. */
  projectPath: string
}

export type ArtifactWritingFailure = {
  /** noProvider - писать некому; refused - модель так и не собрала страницу; failed - сбой. */
  error: 'noProvider' | 'refused' | 'failed'
  detail: string
}

export type ArtifactWriting = AiWriting<ArtifactAsk, ArtifactWritingFailure>

export type ArtifactsState = {
  /** false - книга ещё поднимается. */
  isReady: boolean
  items: ArtifactCard[]
  writings: ArtifactWriting[]
}

/** Что вышло из правки доступа. */
export type ArtifactShareOutcome =
  | { ok: true; link: string | null }
  | {
      ok: false
      /**
       * noAccount - сначала войти в аккаунт; otherAccount - ссылку открыли из другого, и закрыть её может
       * только он; full - нет места; offline - облако не ответило; canvas - холст по ссылке не открывают.
       */
      code: 'noAccount' | 'otherAccount' | 'full' | 'offline' | 'coming' | 'cancelled' | 'canvas'
    }

/** Кто сделал страницу: провайдер разговора. */
export type ArtifactAuthor = { provider: ProviderId | 'ai' | 'user' }

/** Схема адреса страницы внутри IDE и её единственный хозяин: все страницы - один процесс. */
export const PAGE_SCHEME = 'aw-page'
export const PAGE_ORIGIN = `${PAGE_SCHEME}://pages`

export const artifactPageUrl = (id: string, version: string): string =>
  `${PAGE_ORIGIN}/${id}/${version}/`

/**
 * Холст (ADR 0315) - артефакт обычной веб-страницей, вид записи `canvas`. Хозяин в адресе у каждого
 * свой: один холст не дотягивается до файлов другого.
 */
export const isCanvas = ({ kind }: { kind: string }): boolean => kind === 'canvas'

export const CANVAS_HOST = 'canvas-'

export const canvasUrl = (id: string, version: string): string =>
  `${PAGE_SCHEME}://${CANVAS_HOST}${id}/${version}/index.html`
