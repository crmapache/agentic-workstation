/**
 * Открыть сайт в браузере человека из пункта меню или по просьбе страницы артефакта: окно само никуда не
 * ходит, новое окно перехватывает главный процесс и отдаёт адрес браузеру (openExternalWeb).
 */
export const openLink = (url: string): void => {
  window.open(url, '_blank', 'noopener,noreferrer')
}
