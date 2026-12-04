/**
 * Расширение файла строчными: после последней точки имени, у имени без точки - пусто. Пути
 * обоих видов (`/` и `\`): правило одно на окно и главный процесс, а путь бывает виндовым.
 */
export const extensionOf = (path: string): string => {
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1)
  const dot = name.lastIndexOf('.')

  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}
