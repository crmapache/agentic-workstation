import { machineTimeZone } from '@shared/zone-time'

/**
 * Часы `Date` главного процесса - заново по поясу системы. V8 запоминает пояс на первом обращении и
 * сам о смене не узнаёт: окну о ней говорит Chromium, а главному процессу - никто, и его «сейчас
 * девять» оставалось бы старым до перезапуска IDE (ADR 0293). Node велит V8 забыть пояс, когда
 * трогают `TZ`; своей переменной у IDE нет, и удаление несуществующей ничего, кроме этого, не делает.
 */
export const redetectTimeZone = (): void => {
  const own = process.env['TZ']

  if (own === undefined) delete process.env['TZ']
  else process.env['TZ'] = own
}

let settled = ''

/**
 * Пояс компьютера, по которому в главном процессе уже идут и часы `Date`. Расчёт срока берёт пояс
 * отсюда: `Intl` узнаёт о новом раньше `Date`, и срок, посчитанный между ними, был бы неверным.
 */
export const settledTimeZone = (): string => {
  const zone = machineTimeZone()

  if (zone !== settled) {
    redetectTimeZone()
    settled = zone
  }

  return zone
}
