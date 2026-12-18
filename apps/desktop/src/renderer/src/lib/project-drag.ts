/**
 * Перетаскивание путей проекта между частями окна (дерево файлов → поле Claude Code, в папку дерева):
 * свой MIME, пути от корня проекта по строке, папка кончается «/». Внутри страницы это
 * обычный DnD - системе пути не нужны.
 */
export const PROJECT_PATHS_MIME = 'application/x-agentic-workstation-paths'

/**
 * Положить пути в перетаскивание; text/plain - тот же список, если бросят мимо панели. Копия или
 * перенос: поле Claude Code берёт копией, дерево файлов переносит в папку (ADR 0189).
 */
export const writeProjectPaths = (transfer: DataTransfer, paths: readonly string[]): void => {
  transfer.setData(PROJECT_PATHS_MIME, paths.join('\n'))
  transfer.setData('text/plain', paths.join('\n'))
  transfer.effectAllowed = 'copyMove'
}

/** Пути из перетаскивания, если оно наше; иначе пусто. */
export const readProjectPaths = (transfer: DataTransfer | null): string[] =>
  (transfer?.getData(PROJECT_PATHS_MIME) ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

/** Тащат файлы (Finder или дерево IDE), а не кусок текста: поле чата и комментарий карточки. */
export const carriesFiles = (transfer: DataTransfer | null): boolean =>
  Array.from(transfer?.types ?? []).some((type) => type === 'Files' || type === PROJECT_PATHS_MIME)
