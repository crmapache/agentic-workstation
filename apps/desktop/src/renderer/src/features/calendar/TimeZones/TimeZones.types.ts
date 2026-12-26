/** Строка панели: пояс и что на его часах в выбранный момент. */
export type ZoneRowModel = {
  timeZone: string
  city: string
  /** Сокращение часов пояса на этот момент: «CST», летом «CDT»; своего нет - пусто. */
  short: string
  /** Пояс этого компьютера: стоит первым, от него считается разница. */
  isLocal: boolean
  /** На сколько минут часы пояса впереди местных; позади - меньше нуля. */
  shift: number
  /** День на часах пояса, «2026-12-23». */
  day: string
  /** День не тот, что у местных часов. */
  isOtherDay: boolean
  /** Минуты от полуночи на часах пояса. */
  minutes: number
}

export type TimeZonesPanelProps = {
  /** Закрыть панель: за ней открываются настройки. */
  onClose: () => void
}

export type ZoneRowProps = {
  row: ZoneRowModel
  /** Человек набрал время на часах этого пояса, минуты от полуночи того же дня. */
  onPick: (row: ZoneRowModel, minutes: number) => void
}

export type ZoneTimeFieldProps = {
  /** Чьё это время - для скринридера. */
  label: string
  minutes: number
  onChange: (minutes: number) => void
}

/** Что набирают: сам текст и половина дня, какой она была до набора. */
export type TimeDraft = { text: string; isPm: boolean }
