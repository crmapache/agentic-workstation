import type { CalendarColor, CalendarSourceKind } from '@shared/calendar'
import type { EffortLevel } from '@shared/conversation'
import type { ProviderId } from '@shared/providers'

export type SourceModalProps = {
  /** null - новый источник. */
  sourceId: string | null
}

/**
 * Поля формы источника разом для всех видов: смена вида не теряет набранное, а в черновик уходят
 * только поля выбранного вида.
 */
export type SourceForm = {
  kind: CalendarSourceKind
  name: string
  color: CalendarColor
  visible: boolean
  inOverlaps: boolean
  /** Коннектор вида: Calendar у Google, Browser или Computer у чтения ИИ. */
  connectorId: string
  calendarIds: string[]
  /** Ссылка ICS или страница календаря для ИИ. */
  url: string
  profile: string
  app: string
  /** Как читать этот календарь - слова человека для ИИ. */
  instructions: string
  /** Пояс, в котором календарь показывает время; пусто - как скажет сама страница. */
  timeZone: string
  allowClicks: boolean
  /** Общая запись входа хранилища (id); пусто - не входить. */
  signIn: string
  /** Запасной путь по экрану у источника в браузере (ADR 0177). */
  screenOn: boolean
  screenConnectorId: string
  screenApp: string
  weeksAhead: number
  provider: ProviderId
  model: string
  effort: EffortLevel | ''
}

export type SourceFieldsProps = {
  form: SourceForm
  onChange: (patch: Partial<SourceForm>) => void
}

export type AiFieldsProps = SourceFieldsProps & {
  /** В каком поясе календарь прочитан в прошлый раз; ещё не читан - null. */
  readIn: string | null
}

export type CalendarZoneFieldProps = AiFieldsProps

export type CalendarZoneMenuProps = {
  /** Выбранный пояс; пусто - как показывает календарь. */
  value: string
  onPick: (timeZone: string) => void
}

export type KindFieldsProps = SourceFieldsProps & {
  /** Правка заведённого: ссылку ICS можно оставить прежней. */
  editing: boolean
}

/** Что не так с формой: ключ текста под ней. */
export type SourceFormProblem = 'name' | 'connector' | 'url' | 'profile' | 'app' | 'provider'
