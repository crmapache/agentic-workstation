/** Вид источника: прямой (Google, ICS) или его читает ИИ (в браузере, на экране). */
export type SourceKind = 'google' | 'ics' | 'ai-browser' | 'ai-screen'

export const SOURCE_KINDS: readonly SourceKind[] = ['google', 'ics', 'ai-browser', 'ai-screen']

/**
 * Форма источника на телефоне - поля формы окна, кроме того, чем ИИ читает и запасного пути по
 * экрану: их меняют за столом, IDE оставляет прежние. Поля не своего вида просто не уходят.
 */
export type SourceForm = {
  kind: SourceKind
  name: string
  color: number
  visible: boolean
  inOverlaps: boolean
  connectorId: string
  calendarIds: string[]
  /** ICS - ссылка целиком (пусто у правки - прежняя), браузер - страница календаря. */
  url: string
  profile: string
  instructions: string
  allowClicks: boolean
  /** Общая запись входа хранилища (id); пусто - не входить. */
  signIn: string
  app: string
  weeksAhead: number
}

/** Чего не хватает форме - слово для строки под кнопкой. */
export type SourceProblem = 'name' | 'connector' | 'url' | 'profile' | 'app'
