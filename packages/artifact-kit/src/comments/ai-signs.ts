import { ICON_DATA } from '../draw/icon-data.ts'

/**
 * Значки ИИ в комментариях - те же, что у панелей провайдеров в IDE (`lib/provider-panels.constants.ts`
 * окна). В общий набор кита они не входят: оттуда значки выбирает агент для содержания страницы.
 * Звёзды Claude - рисунок IDE, остальное - lucide (ISC).
 */
const SIGNS = new Map([
  [
    'claude',
    '<path fill="currentColor" stroke="none" d="M10.5 5.5Q12.2 11.8 18.5 13.5Q12.2 15.2 10.5 21.5Q8.8 15.2 2.5 13.5Q8.8 11.8 10.5 5.5Z"/><path fill="currentColor" stroke="none" d="M18.5 2.5Q19.2 4.8 21.5 5.5Q19.2 6.2 18.5 8.5Q17.8 6.2 15.5 5.5Q17.8 4.8 18.5 2.5Z"/>',
  ],
  [
    'codex',
    '<circle cx="12" cy="12" r="10"/><path d="m14.31 8 5.74 9.94"/><path d="M9.69 8h11.48"/><path d="m7.38 12 5.74-9.94"/><path d="M9.69 16 3.95 6.06"/><path d="M14.31 16H2.83"/><path d="m16.62 12-5.74 9.94"/>',
  ],
  [
    'antigravity',
    '<path d="M20.341 6.484A10 10 0 0 1 10.266 21.85"/><path d="M3.659 17.516A10 10 0 0 1 13.74 2.152"/><circle cx="12" cy="12" r="3"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/>',
  ],
  [
    'kimi',
    '<path d="M18 5h4"/><path d="M20 3v4"/><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>',
  ],
  ['opencode', ICON_DATA.boxes],
])

/** Незнакомый ИИ (провайдер новее страницы, клиент снаружи IDE) - общим значком. */
export const aiSign = (ai: string | undefined): string => SIGNS.get(ai ?? '') ?? ICON_DATA.bot
