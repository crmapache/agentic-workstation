import type { LiveView, LiveSource, LivePicture } from '@agentic-workstation/live-view/view'

/** Каким нужен кадр: не шире width пикселей и не чаще раза в столько мс (спрашивается на каждом). */
export type LiveWish = { width: number; gapMs: () => number }

/** Что у источника с разговором сейчас: подпись картинки и стоит ли работа на паузе человека. */
export type LiveLook = { isPaused: boolean; title: string; host: string }

/**
 * Источник картинки: вкладка Chrome или экран. Кадры он берёт, только пока его открыли, - окошко,
 * на которое никто не смотрит, не стоит ничего.
 */
export type LiveSourcePort = {
  readonly kind: LiveSource
  /** Работает ли разговор здесь сейчас; нет - null. */
  look: (conversationId: string) => LiveLook | null
  /** Начать кадры разговора; ответ - перестать. */
  open: (conversationId: string, wish: LiveWish, take: (picture: LivePicture) => void) => () => void
  /** У разговора что-то поменялось: взялся, отпустил, другая страница. */
  onChange: (listener: (conversationId: string) => void) => () => void
}

/** Кто смотрит: окно IDE, телефон или запись. */
export type LiveWatcher = {
  wish: LiveWish
  /** Что в окошке; null - показывать нечего, окошка нет. */
  view: (view: LiveView | null) => void
  picture: (picture: LivePicture) => void
}

/** Таймеры: живые - у IDE, свои - в тестах. Ответ - отменить. */
export type LiveTimer = (run: () => void, ms: number) => () => void

export const liveTimer: LiveTimer = (run, ms) => {
  const timer = setTimeout(run, ms)

  timer.unref()

  return () => clearTimeout(timer)
}
