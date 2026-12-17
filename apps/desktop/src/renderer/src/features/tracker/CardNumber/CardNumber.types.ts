/**
 * Кегль номера - ступенью ниже заголовка, рядом с которым он стоит: xs в строке отправки (заголовок
 * sm), sm на плитке (md), lg в окне карточки (xl).
 */
export type CardNumberSize = 'xs' | 'sm' | 'lg'

export type CardNumberProps = { number: number | null; size: CardNumberSize }
