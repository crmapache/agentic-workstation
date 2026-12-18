import type { UpdateStatus } from '@shared/updates'

/** Состояние, о котором есть что сказать человеку: всё, кроме «новее нет». */
export type UpdateNews = Exclude<UpdateStatus, { kind: 'idle' }>

/** Новая версия, которая ждёт решения человека: найдена или не встала. */
export type UpdateOffer = Extract<UpdateStatus, { kind: 'available' | 'failed' }>

/** Кнопка новой версии: поставить, скачать руками со страницы выпусков, повторить после сбоя. */
export type UpdateActionId = 'install' | 'download' | 'retry'

/** Тон точки новой версии: оранжевая - ждёт установки, красная - установка не удалась. */
export type UpdateMarkTone = 'accent' | 'danger'

/** Новая версия словами и кнопками - одинаково в углу окна и в Settings → Updates. */
export type UpdateView = {
  title: string
  description: string
  tone: 'neutral' | 'danger'
  /** Доля загрузки, от 0 до 1; нет - не качается. */
  progress?: number | undefined
  /** Кнопки по порядку, первая - главная. */
  actions: { id: UpdateActionId; label: string }[]
}
