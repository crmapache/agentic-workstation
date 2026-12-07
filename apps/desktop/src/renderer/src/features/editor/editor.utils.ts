/**
 * Размер файла словами: «24.6 MB», ровные - без дроби: «20 MB». Общее для редактора
 * (файл больше потолка) и просмотра Markdown (картинка больше потолка).
 */
export const formatSize = (bytes: number): string => {
  const megabytes = bytes / 1024 / 1024

  return `${Number.isInteger(megabytes) ? megabytes : megabytes.toFixed(1)} MB`
}

/** Размер файла: байты, КБ или МБ, дробь - только у малых чисел, как в Finder. */
export const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`

  const [value, unit] = bytes < 1024 * 1024 ? [bytes / 1024, 'KB'] : [bytes / 1024 / 1024, 'MB']

  return `${value < 10 ? Number(value.toFixed(1)) : Math.round(value)} ${unit}`
}

/** Место внутри элемента без его полей: как contentRect у ResizeObserver, но сразу. */
export const contentSize = (element: HTMLElement): { width: number; height: number } => {
  const style = getComputedStyle(element)

  return {
    width: element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
    height: element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
  }
}

/**
 * Сколько колонок кода положить в миникарту, чтобы она вышла шириной width. Ширину Monaco
 * задаёт колонками (maxColumn), а колонка - это scale / pixelRatio CSS-пикселя, и scale он на
 * экране с плотностью от 2 удваивает сам (_computeMinimapLayout в editorOptions.js). Поэтому
 * число колонок зависит от экрана: 80 на Retina и обычном мониторе, 120 при масштабе 150%.
 */
export const minimapColumns = (pixelRatio: number, width: number): number => {
  const columnWidth = (pixelRatio >= 2 ? 2 : 1) / pixelRatio
  let columns = Math.ceil(width / columnWidth)

  // Monaco округляет ширину вниз: дробь колонки в долях пикселя не должна отнять пиксель.
  while (Math.floor(columns * columnWidth) < width) columns += 1

  return columns
}
