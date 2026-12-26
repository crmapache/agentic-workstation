import { machineTimeZone } from './zone-time'

export type LocalFormat = { format: (at: number | Date) => string }

/**
 * Дата или час словами на часах этого компьютера - вместо `new Intl.DateTimeFormat` без пояса.
 * Тот запоминает пояс в миг создания: после перелёта сетка календаря стояла по новым часам, а
 * подписи на ней писались по старым, пока IDE не перезапустят (ADR 0293). Этот меняется вместе с
 * поясом. Дате без часов (срок, событие на весь день) он не нужен: ей - пояс UTC явно.
 */
export const localFormat = (locale: string, options: Intl.DateTimeFormatOptions): LocalFormat => {
  let made: { zone: string; formatter: Intl.DateTimeFormat } | null = null

  return {
    format: (at) => {
      const zone = machineTimeZone()

      if (made?.zone !== zone) {
        made = { zone, formatter: new Intl.DateTimeFormat(locale, { ...options, timeZone: zone }) }
      }

      return made.formatter.format(at)
    },
  }
}
