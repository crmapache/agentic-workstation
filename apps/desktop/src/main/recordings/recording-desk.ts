import { randomUUID } from 'node:crypto'

import type { FeedPatch, ToolFeedItem } from '@shared/conversation-feed'

import type { LiveDesk } from '../live-view/live-desk'
import type { LiveTimer, LiveSourcePort } from '../live-view/live-view.types'
import { liveTimer } from '../live-view/live-view.types'
import { RecordingSession } from './recording-session'
import type { RecordingStore } from './recording-store'

/** Разговор панели, у которого есть лента: записи прогонов без вкладки показать негде. */
export type RecordedChat = { projectPath: string; sessionId: string; isWorking: boolean }

type Running = {
  id: string
  startedAt: number
  session: RecordingSession
  close: () => void
  /** Последний вызов Browser или Computer Use - под ним запись встанет в ленту. */
  anchor: string | null
  /** Чей разговор, как его видели последний раз: закрытой вкладки в конце хода уже нет. */
  chat: RecordedChat
}

/** Вызов браузера или экрана: имя сервера коннектора начинается с его вида. */
const isScreenWork = ({ name, action }: ToolFeedItem): boolean =>
  action.kind === 'mcp'
    ? /^(browser|computer)\b/.test(action.server)
    : /\b(browser-|computer\b)/.test(name)

/**
 * Записывает, что ИИ делает в браузере и на экране (ADR 0311): одна запись на ход разговора. Начинается,
 * когда он взялся за вкладку или экран, и кончается с ходом. Это ещё один смотрящий живой картинки:
 * своих снимков не делает.
 */
export class RecordingDesk {
  private readonly running = new Map<string, Running>()
  private readonly ending = new Set<Promise<void>>()

  constructor(
    private readonly deps: {
      live: LiveDesk
      sources: readonly LiveSourcePort[]
      store: RecordingStore
      chat: (conversationId: string) => RecordedChat | null
      /** Включены ли записи в настройках. */
      isOn: () => boolean
      /** Ужать кадр до ширины записи. */
      shrink: (jpeg: Uint8Array) => Uint8Array
      timer?: LiveTimer
      now?: () => number
    },
  ) {
    for (const source of deps.sources) {
      source.onChange((conversationId) => {
        if (source.look(conversationId)) this.begin(conversationId)
      })
    }
  }

  /** Лента разговора поменялась: какой вызов браузера или экрана последний. */
  heard(patch: Pick<FeedPatch, 'conversationId' | 'upserts'>): void {
    const running = this.running.get(patch.conversationId)

    if (!running) return

    for (const item of patch.upserts) {
      if (item.kind === 'tool' && isScreenWork(item)) running.anchor = item.id
    }
  }

  /** Разговоры панелей поменялись: ход кончился - запись тоже. */
  conversationsChanged(): void {
    for (const [conversationId, running] of [...this.running]) {
      const chat = this.deps.chat(conversationId)

      // id сессии на первом ходу появляется уже по дороге.
      if (chat) running.chat = chat
      if (!chat?.isWorking) this.end(conversationId)
    }
  }

  /** Выход из IDE: дописать всё, что идёт. */
  async shutdown(): Promise<void> {
    for (const conversationId of [...this.running.keys()]) this.end(conversationId)

    await Promise.all(this.ending)
  }

  private begin(conversationId: string): void {
    const { live, store, isOn, shrink, timer = liveTimer, now = Date.now } = this.deps
    const chat = this.running.has(conversationId) || !isOn() ? null : this.deps.chat(conversationId)

    if (!chat?.isWorking) return

    const id = randomUUID()
    const session = new RecordingSession(store.pathOf(id), timer, shrink, now)
    const running: Running = {
      id,
      startedAt: now(),
      session,
      close: () => undefined,
      anchor: null,
      chat,
    }

    this.running.set(conversationId, running)
    running.close = live.watch(conversationId, session.watcher)
  }

  private end(conversationId: string): void {
    const running = this.running.get(conversationId)

    if (!running) return

    this.running.delete(conversationId)
    running.close()

    const work = this.keep(conversationId, running)
      .catch((error: unknown) => console.warn('[recordings] запись не сохранилась', error))
      .finally(() => this.ending.delete(work))

    this.ending.add(work)
  }

  private async keep(conversationId: string, running: Running): Promise<void> {
    const { store } = this.deps
    const { id, startedAt, session, anchor, chat } = running
    const recorded = await session.finish()

    if (!recorded || !anchor) return store.discard(id)

    const { map, poster, sources, title, host } = recorded

    await store.add(
      {
        id,
        projectPath: chat.projectPath,
        conversationId,
        sessionId: chat.sessionId,
        anchor,
        sources,
        title,
        host,
        startedAt,
        durationMs: map.durationMs,
        bytes: map.bytes,
        poster,
        isGone: false,
      },
      map,
    )
  }
}
