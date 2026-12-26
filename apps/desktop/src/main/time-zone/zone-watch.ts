import { app, powerMonitor } from 'electron'

import { SECOND_MS } from '@shared/time-units'
import { readMachineTimeZone } from '@shared/zone-time'

import { settledTimeZone, redetectTimeZone } from './settled-zone'

/** Как часто сверять пояс: один вопрос к Intl, десятки микросекунд. */
const CHECK_MS = 5 * SECOND_MS

const listeners = new Set<() => void>()

/** Позвать, когда компьютер сменил пояс и часы `Date` уже идут по новому. Ответ - отписаться. */
export const onTimeZoneChange = (listener: () => void): (() => void) => {
  listeners.add(listener)

  return () => void listeners.delete(listener)
}

/**
 * Сторож пояса компьютера (ADR 0293): перелёт, автоматический пояс системы, настройка руками. Один на
 * процесс и до выхода IDE. События об этом у Electron нет, поэтому пояс сверяется раз в несколько
 * секунд, а после сна, разблокировки экрана и возвращения в окно - сразу и с вопросом к самой системе.
 */
export const startTimeZoneWatch = (): void => {
  let known = settledTimeZone()

  const check = () => {
    const zone = settledTimeZone()

    if (zone === known) return

    known = zone
    for (const listener of listeners) listener()
  }
  const ask = () => {
    redetectTimeZone()
    readMachineTimeZone()
    check()
  }

  setInterval(check, CHECK_MS).unref()
  powerMonitor.on('resume', ask)
  powerMonitor.on('unlock-screen', ask)
  app.on('browser-window-focus', ask)
}
