import '../styles/canvas-tab.css'

import type { FromCanvas, CanvasTabData } from '../canvas/messages.ts'

/**
 * Холст вкладкой браузера (ADR 0315): страница IDE во весь экран держит его во фрейме. Напрямую его не
 * открываем: сам себе хозяин, он увёл бы вкладку на любой адрес, а фрейму это запрещает CSP этой страницы.
 */
const answer = await fetch('page.json')
if (answer.ok) {
  const { title, src } = (await answer.json()) as CanvasTabData
  document.title = title
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts allow-forms')
  frame.title = title
  frame.src = src
  document.body.append(frame)
  addEventListener('message', (event: MessageEvent<FromCanvas>) => {
    if (event.source !== frame.contentWindow || event.data.aw !== 'link') return
    // Ссылку открывает человек нажатием, а не скрипт холста сам по себе.
    if (navigator.userActivation.isActive && /^(https?|mailto):/i.test(event.data.href))
      open(event.data.href, '_blank', 'noopener')
  })
}
