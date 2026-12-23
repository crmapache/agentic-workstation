import type { BlockOf } from '../schema/registry.ts'
import type { Draw } from './context.ts'
import { cap, esc, chip, each, icon, badge } from './html.ts'
import type { IconName } from './icon-names.ts'

const hue = (who: string) =>
  ([...who].reduce((sum, char) => sum + (char.codePointAt(0) ?? 0), 0) * 47) % 360

/** Лицо человека: первые буквы имени на своём оттенке. */
export const avatar = (who: string) => {
  const letters = who
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => [...part][0] ?? '')
    .join('')

  return `<i class="avatar" style="--h:${hue(who)}">${cap(letters.toUpperCase() || '?')}</i>`
}

export const paragraphs = (d: Draw, text: string, className = '') =>
  each(
    text.split(/\n\s*\n/).filter((part) => part.trim()),
    (part) =>
      `<p${className ? ` class="${className}"` : ''}>${d.text(part.trim()).replace(/\n/g, '<br>')}</p>`,
  )

export const text = (block: BlockOf<'text'>, d: Draw) =>
  paragraphs(d, block.text, block.small ? 'small' : '')

export const lead = (block: BlockOf<'lead'>, d: Draw) =>
  `<p class="first">${d.text(block.text)}</p>`

export const heading = (block: BlockOf<'heading'>, d: Draw) => `<h3>${d.text(block.text)}</h3>`

export const list = (block: BlockOf<'list'>, d: Draw) =>
  block.numbered
    ? `<ol class="numbered">${each(block.items, (item) => `<li><div>${d.text(item)}</div></li>`)}</ol>`
    : `<ul class="plain">${each(block.items, (item) => `<li>${d.text(item)}</li>`)}</ul>`

export const checks = (block: BlockOf<'checks'>, d: Draw) =>
  `<ul class="checks">${each(block.items, (item) => `<li data-done="${Boolean(item.done)}"><i class="tickbox">${item.done ? icon('check', 14) : ''}</i><span>${d.text(item.text)}</span></li>`)}</ul>`

export const terms = (block: BlockOf<'terms'>, d: Draw) =>
  `<dl class="terms">${each(block.items, (item) => `<div><dt>${d.text(item.term)}</dt><dd>${d.text(item.text)}</dd></div>`)}</dl>`

export const quote = (block: BlockOf<'quote'>, d: Draw) => {
  const about = block.about ? `<small>${esc(block.about)}</small>` : ''
  const foot = block.who
    ? `<footer data-align-ignore="знак стоит по середине двух строк, а не у первой">${avatar(block.who)}<span><b>${esc(block.who)}</b>${about}</span></footer>`
    : ''

  return `<blockquote class="quote"><p>${d.text(block.text)}</p>${foot}</blockquote>`
}

/** Своя фраза крупно посреди текста - чтобы её увидел и тот, кто листает. */
export const pull = (block: BlockOf<'pull'>, d: Draw) => `<p class="pull">${d.text(block.text)}</p>`

const SIGNS: Record<string, IconName> = {
  good: 'circle-check',
  warn: 'triangle-alert',
  bad: 'octagon-alert',
}

export const callout = (block: BlockOf<'callout'>, d: Draw) =>
  `<aside class="callout" data-align-ignore="знак стоит по середине двух строк, а не у первой" data-tone="${esc(block.tone)}">${chip(SIGNS[block.tone] ?? 'info')}<div><b>${d.text(block.title)}</b><p>${d.text(block.text)}</p></div></aside>`

/** Разговор: кто что сказал. Свои слова - справа, цветом страницы. */
export const chat = (block: BlockOf<'chat'>, d: Draw) =>
  `<ol class="chat-log" data-align-ignore="аватар стоит у низа реплики, как в мессенджере">${each(
    block.lines,
    (one, i) =>
      `<li class="${one.mine ? 'is-mine' : ''}${one.who === block.lines[i - 1]?.who ? ' is-more' : ''}">${avatar(one.who)}<div><b>${esc(one.who)}</b><p>${d.text(one.text)}</p></div></li>`,
  )}</ol>`

/** Формулу рисует сам браузер (MathML), переводит её из LaTeX поведение страницы - formula.ts. */
export const formula = (block: BlockOf<'formula'>, d: Draw) =>
  `<figure class="formula" data-align-ignore="в формуле дробь и степени стоят на своих строках"><div data-tex="${esc(block.tex)}"><code>${esc(block.tex)}</code></div>${block.text ? `<figcaption>${d.text(block.text)}</figcaption>` : ''}</figure>`

export const divider = () => '<hr class="divider">'

export const notes = (block: BlockOf<'notes'>, d: Draw) =>
  `<ol class="notes">${each(block.items, (item, i) => `<li id="note-${i + 1}"><span>${d.text(item)} <a href="#ref-${i + 1}" aria-label="${esc(d.w.back)}">${icon('rotate-ccw', 13)}</a></span></li>`)}</ol>`

/** Главное сверху: что вынести со страницы, если дальше не читать. */
export const summary = (block: BlockOf<'summary'>, d: Draw) =>
  `<section class="summary"><h2>${d.text(block.title ?? d.w.short)}</h2><ul>${each(block.items, (item) => `<li>${d.text(item)}</li>`)}</ul></section>`

export const badgeOf = (value: { text: string; tone?: BlockOf<'callout'>['tone'] | undefined }) =>
  badge(value.text, value.tone)
