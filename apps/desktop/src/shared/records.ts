/**
 * Значение - объект с полями (не null и не массив): первый шаг любого ручного разбора unknown -
 * ответа CLI, файла настроек, запроса окна. Одна проверка на главный процесс, окно и shared: копии,
 * пропускавшие массивы, стояли и на границе с окном.
 */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
