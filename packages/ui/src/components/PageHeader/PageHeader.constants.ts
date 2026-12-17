import type { IconButtonSize } from '../IconButton/IconButton.types'
import type { PageHeaderSize } from './PageHeader.types'

// «?» шапки - ростом с её ряд (ADR 0227): в шапке вида кнопки md, в шапке боковой панели - sm.
export const HELP_SIZE: Record<PageHeaderSize, IconButtonSize> = { md: 'md', sm: 'sm' }

// Заголовок шапки вида крупнее подписей кнопок справа (lg и md): все стоят серединой заглавных по
// середине полосы, а базовые линии разного кегля врозь на полразницы высоты заглавных (ADR 0228).
// Поставить на одну базовую линию - значит поднять заголовок с середины полосы и от плитки иконки
// рядом; замер ui-align сравнивал бы его с кнопкой у другого края полосы. В шапке sm кегль один.
export const TITLE_ALIGN_IGNORE: Record<PageHeaderSize, string | undefined> = {
  md: 'Заголовок крупнее подписей кнопок справа: середины заглавных на середине полосы, базовые линии разного кегля врозь',
  sm: undefined,
}
