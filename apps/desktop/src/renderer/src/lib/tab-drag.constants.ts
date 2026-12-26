/**
 * Свойства страницы вдоль оси ряда (DragAxis): из них снимок мест, сдвиг вкладки в матрице
 * transform и прокрутка ряда. Вкладки - по горизонтали, иконки полосы окна - по вертикали.
 */
export const AXIS_KEYS = {
  x: {
    start: 'left',
    end: 'right',
    size: 'width',
    scroll: 'scrollLeft',
    scrollSize: 'scrollWidth',
    clientSize: 'clientWidth',
  },
  y: {
    start: 'top',
    end: 'bottom',
    size: 'height',
    scroll: 'scrollTop',
    scrollSize: 'scrollHeight',
    clientSize: 'clientHeight',
  },
} as const
