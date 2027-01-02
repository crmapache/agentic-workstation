import { join } from 'node:path'

import { BrowserWindow } from 'electron'

import { isWindowHidden } from '../app-profile'
import { IS_MAC } from '../platform'
import { markOverlay } from '../window/overlay-windows'

/**
 * Страницы накладных окон Computer - входы рендерера рядом с index.html: капсула, стрелка ИИ,
 * метки показа Walkthrough (ADR 0134) и панель инструментов человека в нём (ADR 0135).
 */
export type OverlayPage = 'capsule' | 'pointer' | 'walkthrough' | 'walkthrough-panel'

/**
 * Накладное окно Computer поверх всех приложений (капсула ADR 0057, стрелка ИИ ADR 0079): без
 * рамки и фокуса - иначе оно забирало бы ввод у приложения, в котором работает ИИ, - на всех
 * рабочих столах и поверх полноэкранных приложений, закрыто от захвата экрана. above - на
 * сколько ступеней выше других накладных окон того же слоя: стрелка ложится поверх капсулы, метки
 * показа (-1) - под ней.
 */
export const createOverlayWindow = (
  rendererUrl: string | undefined,
  page: OverlayPage,
  size: { width: number; height: number },
  above = 0,
): BrowserWindow => {
  const window = new BrowserWindow({
    ...size,
    // Мак: панель поверх и полноэкранных приложений. Windows: toolbar - без кнопки на панели
    // задач и без места в Alt+Tab.
    type: IS_MAC ? 'panel' : 'toolbar',
    show: false,
    frame: false,
    // Без своих углов системы: окну без рамки macOS и Windows 11 скругляют углы маской (на новых
    // macOS - почти в полкапсулы) и рисуют по краю свою светлую кайму. Маска срезала рамку
    // капсулы на скруглениях, а стрелке ИИ - острие в углу окна. Углы рисует страница.
    roundedCorners: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    // Первое нажатие по окну без фокуса доходит до страницы, а не уходит на «сделать окно
    // активным»: Pause и Stop капсулы, инструменты показа и рисунок пометки.
    acceptFirstMouse: true,
    skipTaskbar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // У спрятанной копии агента страница без этого засыпает: отсчёт капсулы стоял бы.
      ...(isWindowHidden() && { backgroundThrottling: false }),
    },
  })

  markOverlay(window)
  window.setAlwaysOnTop(true, 'screen-saver', above)
  // Без skipTransformProcessType Electron зовёт app.dock.hide(): IDE пропадала из Dock и меню
  // до перезапуска. Поверх полноэкранных приложений панель встаёт и так - это даёт тип panel.
  if (IS_MAC) {
    window.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    })
  }

  // Модель накладное окно не видит: на снимке она не отличила бы его от приложения. На Windows
  // это WDA_EXCLUDEFROMCAPTURE (Windows 10 2004 и новее).
  window.setContentProtection(true)
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  if (rendererUrl) void window.loadURL(new URL(`${page}.html`, rendererUrl).href)
  else void window.loadFile(join(__dirname, `../renderer/${page}.html`))

  return window
}

/**
 * Показать накладное окно без фокуса. Спрятанная копия агента накладок не показывает: капсула и
 * стрелка проверки встали бы поверх работы человека.
 */
export const showOverlay = (window: BrowserWindow): void => {
  if (!isWindowHidden() && !window.isVisible()) window.showInactive()
}

/**
 * Снимок без накладного окна там, где система не умеет исключить его из захвата (старый Windows
 * 10, isOverlayInShots): окно прозрачно на время снимка. Где умеет - снимок как есть.
 */
export const withoutOverlay = async <T>(
  window: BrowserWindow | null,
  isInShots: boolean,
  shoot: () => Promise<T>,
): Promise<T> => {
  if (!isInShots || !window?.isVisible()) return shoot()

  window.setOpacity(0)

  try {
    return await shoot()
  } finally {
    if (!window.isDestroyed()) window.setOpacity(1)
  }
}
