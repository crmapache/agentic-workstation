import { mountComments } from '../comments/layer.ts'
import type { Comments } from '../comments/layer.ts'
import type { CommentsHost } from '../comments/thread.ts'
import { esc, icon } from '../draw/html.ts'
import { drawPage } from '../draw/page.ts'
import type { PageInfo } from '../draw/page.ts'
import type { ArtifactDoc } from '../schema/document.ts'
import type { Lang, Palette } from '../schema/plain.ts'
import { contentWords } from '../words/content.ts'
import { dirOf, interfaceWords } from '../words/interface.ts'
import { mountBehavior } from './behavior.ts'
import { mountFit, fitLayouts } from './fit.ts'
import { mountFormulas } from './formula.ts'
import { mountLanguage } from './language.ts'
import { mountMotion } from './motion.ts'
import { openReport } from './report.ts'
import type { Reason } from './report.ts'
import { mountTip } from './tip.ts'

/** Отсюда ставят IDE: гость, которому понравилась страница, видит, чем она сделана, и может скачать. */
const RELEASES = 'https://github.com/crmapache/agentic-workstation-releases'

/** Кто показывает страницу: окно IDE или публичный сайт. Всё, чем они отличаются, - здесь. */
export interface PageHost {
  /** Ключ памяти страницы в браузере: набранное и открытая панель не путаются между страницами. */
  key: string
  doc: ArtifactDoc
  info: PageInfo
  urlOf(src: string): string
  /** Язык интерфейса страницы: комментарии, подвал. */
  lang: Lang
  comments: CommentsHost | null
  isCommentsOpen?: boolean | undefined
  /** Публичный адрес страницы: по нему гость открывает ветку. Приватную никто не увидит - его нет. */
  address?: string | null
  /** Гостю - список языков и жалоба, автору в IDE они не нужны. */
  isGuest: boolean
  report?(reason: Reason): Promise<void>
  /** IDE открывает ссылки и сохраняет файлы сама; на сайте это делает браузер. */
  openLink?(href: string): void
  saveFile?(href: string, name: string): void
}

export interface Page {
  setPalette(palette: Palette): void
  openComments(threadId?: string): void
  setAddress(address: string | null): void
  /** Страница на экране, буквы свои, раскладка примерена: дальше она с места не сойдёт. */
  settled: Promise<void>
}

/** Ссылки и файлы страницы внутри IDE: из песочницы фрейма наружу ведёт только окно. */
const mountLinks = (host: PageHost) => {
  if (!host.openLink && !host.saveFile) return
  document.addEventListener('click', (event) => {
    const link = event.target instanceof Element ? event.target.closest('a') : null
    if (!link || link.getAttribute('href')?.startsWith('#')) return
    event.preventDefault()
    if (link.hasAttribute('download')) host.saveFile?.(link.href, link.download)
    else host.openLink?.(link.href)
  })
}

export const mountPage = (host: PageHost): Page => {
  const { doc, info } = host
  const root = document.documentElement
  let { lang } = host
  root.classList.add('aw-page')
  root.classList.toggle('has-lang', host.isGuest)
  root.lang = doc.lang ?? 'en'
  root.dataset.palette = info.palette
  root.dataset.kind = doc.kind ?? 'report'
  document.title = doc.title.replace(/[*=`]/g, '')
  document.body.className = 'aw-body'
  document.body.innerHTML = `<div class="aw-sheet">${drawPage(doc, info, (src) => host.urlOf(src))}</div>`
  // Направление - у самой страницы, а не у документа: панель комментариев стоит справа всегда.
  document.querySelector<HTMLElement>('.doc')?.setAttribute('dir', dirOf(doc.lang ?? 'en'))

  const words = contentWords(doc.lang ?? 'en')
  let comments: Comments | null = null
  const showLang = () => {
    const ui = interfaceWords(lang)
    const made = document.querySelector<HTMLElement>('.made')
    if (!made) return
    made.lang = lang
    made.dir = dirOf(lang)
    const report = host.report
      ? `<button type="button" class="report">${icon('flag', 14)}<span>${esc(ui.report)}</span></button>`
      : ''
    // Без referrer: адрес страницы знает только тот, кому дали ссылку.
    made.innerHTML = `<a href="${RELEASES}" target="_blank" rel="noreferrer">${esc(ui.made)}</a> ${report}`
    const button = made.querySelector<HTMLElement>('.report')
    if (button)
      button.onclick = () =>
        openReport(lang, (reason) => host.report?.(reason) ?? Promise.resolve())
  }

  showLang()
  // Раскладка - раньше комментариев и движения: они встают по готовым местам.
  const settled = mountFit()
  mountTip()
  if (host.isGuest) {
    mountLanguage(lang, (next) => {
      lang = next
      showLang()
      comments?.setLang(next)
    })
  }
  if (host.comments) {
    comments = mountComments(host.comments, {
      key: host.key,
      lang,
      isOpen: host.isCommentsOpen,
      address: host.address ?? null,
    })
  }
  mountBehavior(words)
  mountLinks(host)
  mountMotion(() => comments?.redraw())
  // Формула выше своей записи: плитке с ней нужна новая высота.
  void mountFormulas().then(() => fitLayouts(document))

  return {
    // Цвет меняется на открытой странице: тона перетекают сами, прокрутка и набранное на месте.
    setPalette: (palette) => {
      root.dataset.palette = palette
    },
    openComments: (threadId) => comments?.open(threadId),
    setAddress: (address) => comments?.setAddress(address),
    settled: settled.then(() => comments?.redraw()),
  }
}
