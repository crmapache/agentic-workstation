import { isShown } from './shown.ts'

/**
 * Место чтения: агент поправил страницу, фрейм открыл новую версию - а человек остаётся там, где читал.
 * Помнится, пока открыта IDE.
 */
export const keepPlace = (key: string) => {
  const name = `aw-place:${key}`
  const from = Number(sessionStorage.getItem(name))
  if (from > 0) scrollTo({ top: from, behavior: 'instant' })
  addEventListener(
    'scroll',
    () => {
      // Спрятанную страницу браузер ставит в начало сам: это не место, где читали.
      if (isShown()) sessionStorage.setItem(name, String(Math.round(scrollY)))
    },
    { passive: true },
  )
}
