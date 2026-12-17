/** Сколько ответа брать в метку прогона. */
export const MARK_CHARS = 40

/** Допуск обмера ширины дороги: обмер подгоняется под сетку экрана и бывает на волосок уже. */
export const ROAD_SNAP = 1

/** Как часто перерисовывать часы идущих прогонов: показание в секундах. */
export const CLOCK_TICK_MS = 1000

/** Ответ-ссылка целиком: чип покажет её адрес, а не первые слова. */
export const LINK_ANSWER = /^https?:\/\/\S+$/i

/** Протокол и www ссылки: в чипе они - одинаковое начало каждой ссылки, без них виден адрес. */
export const LINK_SCHEME = /^https?:\/\/(?:www\.)?/i

/** Ключ в localStorage: какие очереди свёрнуты (ADR 0231). */
export const QUEUE_FOLD_STORAGE_KEY = 'agentic-workstation.scenarios.queue-fold.v1'
