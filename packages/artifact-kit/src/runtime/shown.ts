/**
 * Окно IDE прячет страницу целиком, пока человек в другом виде или проекте: фрейм жив, но места на экране у
 * него нет - ни прокрутить, ни прочесть. Меряем тело: корню браузер и без раскладки отдаёт ширину фрейма.
 */
export const isShown = () => document.body.clientWidth > 0

/** Сделать сейчас, а спрятанной странице - как только её снова покажут. */
export const whenShown = (act: () => void) => {
  if (isShown()) return act()
  const watch = new ResizeObserver(() => {
    if (!isShown()) return
    watch.disconnect()
    act()
  })
  watch.observe(document.body)
}
