/**
 * Кольцо отсчёта рисуется в поле крестика 24×24 (IconButton sm): радиус и толщина - в его
 * единицах, так что кольцо растёт вместе с кнопкой от размера текста.
 */
export const COUNTDOWN_BOX = 24

export const COUNTDOWN_CENTER = COUNTDOWN_BOX / 2

export const COUNTDOWN_STROKE = 1.5

/** Кольцо - по краю кнопки: штрих целиком внутри её поля. */
export const COUNTDOWN_RADIUS = (COUNTDOWN_BOX - COUNTDOWN_STROKE) / 2

export const COUNTDOWN_LENGTH = 2 * Math.PI * COUNTDOWN_RADIUS

// Точка сбоя у значка владельца - на его углу, как метка на значке, а не на линии строки: ui-align
// сравнивает точку с подписью рядом и видит сдвиг - осознанное исключение (ADR 0238). Сам значок
// меряется обычным порядком.
export const ALARM_ALIGN_IGNORE = 'Точка сбоя на углу значка проекта, а не на линии подписи'
