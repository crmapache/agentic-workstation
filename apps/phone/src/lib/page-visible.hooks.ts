import { useSyncExternalStore } from 'react'

const subscribe = (changed: () => void) => {
  document.addEventListener('visibilitychange', changed)

  return () => document.removeEventListener('visibilitychange', changed)
}

/** Видна ли страница: погасший экран и другое приложение поверх - нет. */
export const usePageVisible = (): boolean =>
  useSyncExternalStore(subscribe, () => document.visibilityState === 'visible')
