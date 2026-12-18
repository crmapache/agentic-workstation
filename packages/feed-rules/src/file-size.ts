/**
 * Размер файла: байты, КБ или МБ, дробь - только у малых чисел, как в Finder. Одно правило у окна
 * IDE (вкладки картинки и PDF, файлы комментариев трекера) и телефона (файлы комментариев, ADR
 * 0236): копии подписи размера расходились бы.
 */
export const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`

  const [value, unit] = bytes < 1024 * 1024 ? [bytes / 1024, 'KB'] : [bytes / 1024 / 1024, 'MB']

  return `${value < 10 ? Number(value.toFixed(1)) : Math.round(value)} ${unit}`
}
