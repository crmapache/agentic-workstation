import type { TFunction } from 'i18next'

/** Что на картинке словами: сайт и заголовок страницы; у экрана их нет - своё слово. */
export const liveCaption = (
  t: TFunction,
  { title, host }: { title: string; host: string },
): string => [host, title].filter(Boolean).join(' · ') || t('agentPanel.live.screenCaption')
