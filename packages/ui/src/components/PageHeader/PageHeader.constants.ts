import type { IconButtonSize } from '../IconButton/IconButton.types'
import type { PageHeaderSize } from './PageHeader.types'

// «?» шапки - ростом с её ряд (ADR 0227): в шапке вида кнопки md, в шапке боковой панели - sm.
export const HELP_SIZE: Record<PageHeaderSize, IconButtonSize> = { md: 'md', sm: 'sm' }
