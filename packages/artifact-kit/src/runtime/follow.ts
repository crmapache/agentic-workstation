import { all, scrollKind } from './dom.ts'

/** Содержание следит за чтением: отмечен раздел, который сейчас на экране. */
export const follow = (nav: HTMLElement) => {
  const links = all<HTMLAnchorElement>(nav, 'a[href^="#"]')
  const marks = links.map((link) => document.getElementById(link.hash.slice(1)))
  const row = nav.querySelector<HTMLElement>('div')
  const glide = nav.querySelector<HTMLElement>('div > i')

  const paint = () => {
    const line = innerHeight * 0.3
    let at = 0
    marks.forEach((mark, i) => {
      if (mark && mark.getBoundingClientRect().top <= line) at = i
    })
    if (scrollY + innerHeight >= document.documentElement.scrollHeight - 4) at = links.length - 1
    links.forEach((link, i) => link.classList.toggle('is-here', i === at))
    const here = links[at]
    if (!glide || !row || !here) return
    glide.style.translate = `${here.offsetLeft}px 0`
    glide.style.width = `${here.offsetWidth}px`
    const over = here.offsetLeft - row.scrollLeft
    if (over < 0 || over + here.offsetWidth > row.clientWidth) {
      row.scrollTo({ left: here.offsetLeft - 40, behavior: scrollKind() })
    }
  }

  links.forEach((link, i) => {
    link.onclick = (event) => {
      event.preventDefault()
      marks[i]?.scrollIntoView({ behavior: scrollKind(), block: 'start' })
    }
  })
  addEventListener('scroll', () => requestAnimationFrame(paint), { passive: true })
  addEventListener('resize', paint)
  void document.fonts.ready.then(paint)
}
