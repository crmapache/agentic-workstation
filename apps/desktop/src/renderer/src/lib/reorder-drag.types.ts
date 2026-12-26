/** Точка или сдвиг на странице, в пикселях. */
export type DragPoint = { x: number; y: number }

/** Где стояло несомое или его сосед в начале жеста; размеры - дело раскладки. */
export type ReorderSlot = { id: string }

/** Что двигается под жестом: сам ряд или сетка и то, что под ними листается у края. */
export type ReorderArea = { list: HTMLElement; scroller: HTMLElement }

/**
 * Как стоят вещи, которые переставляют рукой, - ряд (tab-drag) или сетка плиток (grid-drag): место
 * под рукой, сдвиги соседей и прокрутка у края. Сам жест от раскладки не зависит. V - сдвиг: число
 * вдоль оси ряда или точка.
 */
export type ReorderLayout<S extends ReorderSlot, V> = {
  /** Ряд или сетка вокруг того, что взяли; null - жест здесь не начинается. */
  areaOf: (item: HTMLElement) => ReorderArea | null
  /** Место до жеста: без сдвига, который браузер ещё доводит переходом. */
  slotOf: (id: string, node: HTMLElement) => S
  /** Сколько прошла рука - против порога, с которого нажатие становится жестом. */
  distance: (moved: DragPoint) => number
  /** Сдвиг несомого под рукой, не дальше краёв ряда или сетки. */
  clamp: (slots: readonly S[], from: number, moved: DragPoint) => V
  /** Место, куда оно встало бы, с запасом против дрожи руки на границе. */
  nextPlace: (slots: readonly S[], from: number, current: number, offset: V) => number
  /** Сдвиги соседей, уступивших место. */
  shiftsFor: (slots: readonly S[], from: number, place: number) => Record<string, V>
  /** Сдвиг брошенного до его нового места. */
  landing: (slots: readonly S[], from: number, place: number) => V
  /** Шаг прокрутки за кадр, пока рука у края. */
  scrollStep: (area: ReorderArea, pointer: DragPoint) => DragPoint
}

/**
 * Картина жеста для отрисовки: что несут и кто на сколько сдвинут (и несомое, и соседи). Действует
 * только для порядка, в котором жест начался (signature): пришёл новый - картина уже не про него.
 */
export type ReorderView<V> = {
  signature: string
  draggedId: string | null
  /** Брошенное, пока оно доезжает до места: оно ещё лежит поверх соседей. */
  droppedId: string | null
  shifts: Readonly<Record<string, V>>
}

/** Перестановка: id встаёт перед beforeId; ответ - порядок после неё, null - не вышло. */
export type MoveItem = (id: string, beforeId: string | null) => Promise<readonly string[] | null>
