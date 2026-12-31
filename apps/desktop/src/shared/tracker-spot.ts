/** Карточка или группа (колонка, день, недельный лист), к которой ведёт адрес из чата (ADR 0317). */
export type TrackerSpot = {
  id: string
  /** «#412 Заголовок» или название группы с её листом - подсказкой у ссылки. */
  title: string
  listId: string
}

/** Она же с проектом, где откроется; null - её проекта на этом компьютере нет. */
export type PlacedSpot = TrackerSpot & { projectPath: string | null }
