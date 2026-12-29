import { join } from 'node:path'

import { app } from 'electron'

import { IS_MAC } from './platform'

/**
 * Папка отдельного профиля: своё состояние (userData) и свои журналы. Нужна, чтобы
 * собранную IDE можно было запустить рядом с установленной и не задеть её -
 * так работает scripts/update-e2e.sh.
 */
export const PROFILE_DIR_ENV = 'AGENTIC_WORKSTATION_PROFILE_DIR'

/**
 * Окно копии, которую поднимает агент (scripts/agent-window.sh, scripts/update-e2e.sh), встаёт
 * сбоку: на мониторе, где человека нет, и без фокуса. Иначе каждая проверка агента выскакивала
 * поверх его работы (просьба владельца 2026-11-25). «1» - окно сбоку, «hidden» - окна не видно
 * вовсе, и значка в Dock нет: на одном мониторе и сбоку ему негде встать (2026-12-29).
 */
export const WINDOW_ASIDE_ENV = 'AGENTIC_WORKSTATION_WINDOW_ASIDE'

/** Копия, которую поднял агент: её окно - сбоку, и после самообновления тоже. */
export const isWindowAside = (): boolean =>
  process.env[WINDOW_ASIDE_ENV] === '1' || isWindowHidden()

/** Окно копии не показывать: агент смотрит на него только через порт отладки. */
export const isWindowHidden = (): boolean => process.env[WINDOW_ASIDE_ENV] === 'hidden'

/**
 * Копия агента падает молча: в журнал и на выход. Без своего обработчика Electron показывает
 * системное окно «A JavaScript error occurred» поверх работы человека, и оно же не даёт копии
 * закрыться.
 */
const failQuietly = (): void => {
  process.on('uncaughtException', (error) => {
    console.error('[app] копия агента упала:', error)
    app.exit(1)
  })
}

/**
 * С чем открыть новую версию после самообновления: тот же профиль и то же окно сбоку, что у
 * копии, в которой шло обновление. У обычной IDE - ничего.
 */
export const relaunchEnvOf = (profileDir: string | undefined): string[] => [
  ...(profileDir ? [`${PROFILE_DIR_ENV}=${profileDir}`] : []),
  ...(isWindowAside() ? [`${WINDOW_ASIDE_ENV}=${isWindowHidden() ? 'hidden' : '1'}`] : []),
]

/**
 * Выбирает, где IDE хранит состояние. Звать до app.whenReady: от userData зависит
 * и блокировка второго экземпляра. Возвращает папку профиля, если она задана.
 *
 * Без профиля dev всё равно живёт отдельно от установленной IDE: иначе, пока
 * открыта установленная (а в ней эту IDE и разрабатывают), dev молча закрывался
 * бы как «второй экземпляр».
 */
export const applyAppProfile = (): string | undefined => {
  const profileDir = process.env[PROFILE_DIR_ENV]

  if (isWindowAside()) failQuietly()
  // Без политики приложения копия прыгала бы в Dock и попадала в переключатель окон.
  if (isWindowHidden() && IS_MAC) app.setActivationPolicy('accessory')

  if (profileDir) {
    app.setPath('userData', join(profileDir, 'user-data'))
    app.setAppLogsPath(join(profileDir, 'logs'))
    // Отдельный профиль - копия для проверки (окно агента, update-e2e), и связку ключей
    // человека она не трогает: safeStorage берёт ключ «<имя> Safe Storage» из login keychain,
    // а запись установленной IDE с другой подписью macOS отдаёт только после окна «разрешить»,
    // которое некому нажать, - главный процесс стоял бы на нём. Ключ копии живёт в памяти, её
    // секреты не переживают перезапуск - для проверки это то, что нужно.
    app.commandLine.appendSwitch('use-mock-keychain')

    return profileDir
  }

  if (!app.isPackaged) app.setPath('userData', `${app.getPath('userData')} Dev`)

  return undefined
}
