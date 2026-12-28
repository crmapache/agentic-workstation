import { BrowserError } from './browser-error'
import type { Page } from './page'
import { pointScale } from './page-point'
import type { ViewSize } from './view-scale'

/**
 * Сколько страницы за краем окна (ADR 0216): модель по снимку не видит, что лента или список
 * продолжаются ниже, и решает «тут ничего нет», не прокрутив. Строка про прокрутку говорит это
 * прямо - у самой страницы и у крупных прокручиваемых областей внутри неё (лента, переписка,
 * таблица в одностраничном приложении, где сама страница не листается). Места областей - в пикселях
 * картинки видимой части, как x,y у scroll (page-point.ts).
 */

/** Прокрутка одной области в CSS-пикселях: сколько выше и ниже видимого, высота видимого. */
type Scroll = { above: number; below: number; view: number }

/** Область внутри страницы: середина видимой части (для x,y в scroll), размер и имя. */
type Area = Scroll & { x: number; y: number; width: number; height: number; name: string }

type Probe = { view?: ViewSize; page: Scroll | null; areas: Area[] }

/** Меньше этого за краем - прокручивать нечего: тень, отступ, полоса в пару пикселей. */
const EDGE_PX = 40

/** Сколько областей называть: самые крупные, остальное - мелочь вроде выпадающих списков. */
const AREAS_MAX = 3

/** Сколько элементов перебирать: очень длинная страница не должна стоить секунд. */
const ELEMENTS_MAX = 20_000

/**
 * Скрипт в странице - только чтение: прокрутка документа и элементов с собственной прокруткой,
 * которые видны в окне не меньше чем на 5%.
 */
const PROBE = `(() => {
  const H = innerHeight, W = innerWidth;
  const seen = window.visualViewport;
  const view = { width: seen ? seen.width : W, height: seen ? seen.height : H };
  const root = document.scrollingElement || document.documentElement;
  const page = root && root.scrollHeight - root.clientHeight > ${EDGE_PX}
    ? { above: Math.round(root.scrollTop), below: Math.round(root.scrollHeight - root.clientHeight - root.scrollTop), view: root.clientHeight }
    : null;
  const areas = [];
  const all = document.querySelectorAll('body *');
  for (let i = 0; i < all.length && i < ${ELEMENTS_MAX}; i += 1) {
    const el = all[i];
    if (el.scrollHeight - el.clientHeight <= ${EDGE_PX} || el.clientHeight < 80) continue;
    const overflow = getComputedStyle(el).overflowY;
    if (overflow !== 'auto' && overflow !== 'scroll' && overflow !== 'overlay') continue;
    const box = el.getBoundingClientRect();
    const width = Math.min(box.right, W) - Math.max(box.left, 0);
    const height = Math.min(box.bottom, H) - Math.max(box.top, 0);
    if (width <= 0 || height <= 0 || width * height < W * H * 0.05) continue;
    const name = el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('role') || el.id || el.tagName.toLowerCase();
    areas.push({
      x: Math.round(Math.max(box.left, 0) + width / 2), y: Math.round(Math.max(box.top, 0) + height / 2),
      width: Math.round(width), height: Math.round(height), name: name.slice(0, 40),
      above: Math.round(el.scrollTop), below: Math.round(el.scrollHeight - el.clientHeight - el.scrollTop), view: el.clientHeight,
    });
  }
  areas.sort((a, b) => b.width * b.height - a.width * a.height);
  return { view, page, areas: areas.slice(0, ${AREAS_MAX}) };
})()`

const screens = (px: number, view: number): string => {
  const count = Math.round((px / Math.max(1, view)) * 10) / 10

  return `${count} screen${count === 1 ? '' : 's'}`
}

/** Где область: вверху, внизу или сколько экранов выше и ниже. */
export const scrollPlace = ({ above, below, view }: Scroll): string => {
  const top = above <= EDGE_PX ? 'at the top' : `${screens(above, view)} above`
  const bottom = below <= EDGE_PX ? 'at the bottom' : `${screens(below, view)} more below`

  return `${top}, ${bottom}`
}

/**
 * Строка для модели по ответу скрипта; страницу некуда листать и областей нет - так и сказать.
 * scale - пикселей картинки в CSS-пикселе.
 */
export const scrollText = ({ page, areas }: Probe, scale = 1): string => {
  const shown = (px: number) => Math.round(px * scale)
  const parts = [
    page ? `the page is ${scrollPlace(page)}` : areas.length ? '' : 'the page fits the window',
    ...areas.map(
      (area) =>
        `the scrolling area "${area.name}" (${shown(area.width)}x${shown(area.height)} around ${shown(area.x)},${shown(area.y)}) is ${scrollPlace(area)}`,
    ),
  ].filter(Boolean)

  return `Scroll: ${parts.join('; ')}.`
}

/**
 * Строка про прокрутку вкладки: что за краем окна у страницы и у крупных областей. Страница не
 * дала скрипт (свой адрес Chrome, переход посреди вопроса) - пусто: без строки, а не ошибка.
 */
export const scrollLine = async (page: Page): Promise<string> => {
  try {
    const answer = await page.cdp<{ result?: { value?: Probe } }>('Runtime.evaluate', {
      expression: PROBE,
      returnByValue: true,
      silent: true,
    })
    const probe = answer.result?.value

    return probe && Array.isArray(probe.areas)
      ? scrollText(probe, probe.view ? pointScale(page, probe.view) : 1)
      : ''
  } catch (error) {
    if (error instanceof BrowserError && (error.code === 'stopped' || error.code === 'aborted')) {
      throw error
    }

    return ''
  }
}
