import { useSyncExternalStore } from 'react'

import { machineTimeZone } from '@shared/zone-time'

import { ZONE_CHECK_MS } from './machine-zone.constants'

const listeners = new Set<() => void>()

let stop: (() => void) | null = null

const notify = () => {
  for (const listener of listeners) listener()
}

/** Одни часы на всё окно, сколько бы частей ни спрашивало; никто не спрашивает - стоят. */
const start = () => {
  const timer = window.setInterval(notify, ZONE_CHECK_MS)

  window.addEventListener('focus', notify)
  document.addEventListener('visibilitychange', notify)

  return () => {
    window.clearInterval(timer)
    window.removeEventListener('focus', notify)
    document.removeEventListener('visibilitychange', notify)
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  stop ??= start()

  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return

    stop?.()
    stop = null
  }
}

/**
 * Пояс этого компьютера; сменился - компонент перерисуется и напишет время по-новому (ADR 0293). Часы
 * `Date` в окне переводит сам Chromium, а перерисовать он не попросит. Тем, кто показывает час, звать
 * его не надо: он уже внутри `useClockFormat`.
 */
export const useMachineTimeZone = (): string =>
  useSyncExternalStore(subscribe, machineTimeZone, machineTimeZone)
