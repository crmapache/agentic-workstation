/**
 * Живая картинка работы ИИ (ADR 0310): страница, по которой он ходит в Chrome, и экран, пока он на
 * нём действует. Только типы: пакет едет в главный процесс, в окно IDE и в телефон.
 */

/** Откуда картинка: вкладка Chrome (коннектор Browser) или экран (Computer Use). */
export type LiveSource = 'browser' | 'computer'

export const LIVE_SOURCES: readonly LiveSource[] = ['browser', 'computer']

/** Что на картинке: страница со своим заголовком и адресом; у экрана они пусты. */
export type LiveCaption = { source: LiveSource; title: string; host: string }

/**
 * Что показывает окошко. live - картинка идёт; paused - человек поставил ИИ на паузу, экран у него;
 * resting - ИИ отошёл от браузера или экрана (думает, пишет код), стоит последний кадр.
 */
export type LiveView = LiveCaption & { state: 'live' | 'paused' | 'resting' }

/**
 * Стрелка ИИ на экране: доля ширины и высоты картинки и номер нажатия (сменился - круг от острия).
 * У страницы Chrome её нет: курсор агента стоит в самой странице и уже в кадре.
 */
export type LivePointer = { x: number; y: number; presses: number }

/** Кадр: JPEG и стрелка. jpeg null - картинка та же, сдвинулась только стрелка. */
export type LivePicture = { jpeg: Uint8Array | null; pointer: LivePointer | null }
