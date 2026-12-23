import { esc, icon } from '../draw/html.ts'
import type { Lang } from '../schema/plain.ts'
import { dirOf, interfaceWords } from '../words/interface.ts'
import { el, setFold } from './dom.ts'

/** Жалоба на публичную страницу: причина и «спасибо». Без имени и почты. */
export const REASONS = ['spam', 'privacy', 'harmful'] as const
export type Reason = (typeof REASONS)[number]

export const openReport = (lang: Lang, send: (reason: Reason) => Promise<void>) => {
  const words = interfaceWords(lang)
  const options = REASONS.map(
    (reason, i) =>
      `<label><input type="radio" name="why" value="${reason}"${i ? '' : ' checked'}><span>${esc(words[reason])}</span></label>`,
  ).join('')
  const box = el('dialog', {
    className: 'report-box',
    lang,
    dir: dirOf(lang),
    innerHTML: `<form method="dialog"><h2>${esc(words.reportTitle)}</h2>${options}<div class="fold"><div><p class="report-done" role="status">${icon('circle-check', 18)}<span></span></p></div></div><footer><button value="no">${esc(words.close)}</button><button type="button" class="report-send">${esc(words.send)}</button></footer></form>`,
  })
  const form = box.querySelector('form')
  const fold = box.querySelector<HTMLElement>('.fold')
  const status = box.querySelector<HTMLElement>('.report-done span')
  const button = box.querySelector<HTMLButtonElement>('.report-send')
  if (!form || !fold || !status || !button) return
  button.onclick = () => {
    const reason = new FormData(form).get('why') as Reason
    button.disabled = true
    send(reason)
      .then(() => {
        box.classList.add('is-sent')
        status.textContent = words.reportDone
        setFold(fold, true)
      })
      .catch(() => {
        status.textContent = words.failed
        setFold(fold, true)
        button.disabled = false
      })
  }
  box.onclose = () => void setTimeout(() => box.remove(), 260)
  box.onclick = (event) => {
    if (event.target === box) box.close()
  }
  document.body.append(box)
  box.showModal()
}
