/**
 * Ссылка наружу (звонок, событие в календаре, повестка) - новой вкладкой браузера телефона, без
 * адреса страницы телефона в реферере. Только https: другие схемы IDE и не пришлёт, а `javascript:`
 * из чужого календаря не должен выполниться и по ошибке.
 */
export const openLink = (url: string): void => {
  if (!url.startsWith('https://')) return

  window.open(url, '_blank', 'noopener,noreferrer')
}
