import { createContext } from 'react'

/** Слушатель клавиш панели разговора; true - клавиша его, дальше не идёт. */
export type PaneKeyListener = (event: KeyboardEvent, composerEmpty: boolean) => boolean

/**
 * Регистрация слушателя клавиш панели (возвращает отписку) и фокус на саму панель: поле
 * своего ответа отдаёт его, когда Enter ведёт к вопросу с вариантами, - цифры и Enter снова
 * у карточек, а не буквы в поле.
 */
export type PaneKeys = { register: (listener: PaneKeyListener) => () => void; focus: () => void }

/**
 * Клавиши всей панели разговора (как в ACC - по окну плагина): цифры и Enter карточек
 * над полем, Esc, Shift+Tab. Только внутри панели: в дереве файлов и редакторе эти
 * клавиши не её. Цифры карточек ещё и с полосы вкладок и когда фокуса нет нигде (strayDigit).
 */
export const PaneKeysContext = createContext<PaneKeys | null>(null)
