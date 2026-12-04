/** Кольцо рисуется в своём поле 22×22: радиус и толщина - в его единицах, не в пикселях. */
export const RING_BOX = 22

export const RING_CENTER = RING_BOX / 2

export const RING_RADIUS = 8.5

export const RING_STROKE = 2.6

export const RING_LENGTH = 2 * Math.PI * RING_RADIUS

/** Огонёк внутри горящего кольца. lucide принимает число, не токен. */
export const FLAME_SIZE = 9

export const FLAME_STROKE = 2.25

/**
 * Насколько процентов расход обогнал ровный темп до сброса - ступени лестницы окна лимита: до
 * нуля - в запасе, до 15 - быстрее нормы, до 35 - заметно быстрее, дальше - тревога.
 */
export const PACE_WARNING_OVER = 15

export const PACE_HIGH_OVER = 35

/** У самого предела время уже не спасает: 90 и 96 процентов - ступени независимо от темпа. */
export const PACE_HIGH_PERCENT = 90

export const PACE_FULL_PERCENT = 96

/** Заполненность без темпа (контекст разговора): с какого процента ступень выше. */
export const FILL_WARNING_PERCENT = 50

export const FILL_HIGH_PERCENT = 70

export const FILL_DANGER_PERCENT = 85

/** Полоса лимита по уровню сервера: с какого процента предупреждать и тревожить, если он молчит. */
export const LEVEL_WARNING_PERCENT = 70

export const LEVEL_DANGER_PERCENT = 90
