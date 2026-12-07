/**
 * Клавиша «удалить» на строке истории: Delete, на маке ещё ⌘⌫ (как в Finder), на Windows -
 * Ctrl+Backspace. Голый Backspace - нет: им стирают в поле поиска над списком.
 */
export const isDeleteKey = (event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey'>): boolean =>
  event.key === 'Delete' || (event.key === 'Backspace' && (event.metaKey || event.ctrlKey))
