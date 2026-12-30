import type { HeldTab } from './browser-sessions'

/**
 * Снять страницу для модели. Под снимок с обрезкой Chrome на миг меняет размер окна страницы, и
 * такой кадр попадает в трансляцию: пока вкладка снимается, живая картинка его узнаёт и пропускает
 * (browser-live.ts, ADR 0310).
 */
export const whileShooting = async <T>(tab: HeldTab, shoot: () => Promise<T>): Promise<T> => {
  tab.shooting = (tab.shooting ?? 0) + 1

  try {
    return await shoot()
  } finally {
    tab.shooting -= 1
  }
}
