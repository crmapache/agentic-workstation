import type { Block, BlockOf } from '../schema/registry.ts'
import type { Draw } from './context.ts'
import { cap, esc, each, icon } from './html.ts'

/** То, что читатель нажимает: вкладки, вопросы, кнопки. Оживляет их runtime/behavior.ts. */
export type DrawBlocks = (blocks: readonly Block[], d: Draw) => string

export const tabs = (block: BlockOf<'tabs'>, d: Draw, blocks: DrawBlocks) => {
  const id = d.id('tabs')
  const row = each(
    block.items,
    ({ name }, i) =>
      `<button type="button" role="tab" id="${id}-t${i}" aria-controls="${id}-p${i}" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ''}>${cap(name)}</button>`,
  )
  const pages = each(
    block.items,
    (item, i) =>
      `<div class="tab-page${i ? '' : ' is-shown'}" role="tabpanel" id="${id}-p${i}" aria-labelledby="${id}-t${i}"${i ? ' inert' : ''}><div>${blocks(item.blocks, d)}</div></div>`,
  )

  return `<div class="tabs" data-tabs><div class="tab-row" role="tablist" style="--n:${block.items.length}"><i></i>${row}</div>${pages}</div>`
}

export const faq = (block: BlockOf<'faq'>, d: Draw) =>
  `<div class="faq">${each(
    block.items,
    ({ question, answer }, i) =>
      `<div class="faq-item"><button type="button" aria-expanded="${i === 0}" data-fold><span>${d.text(question)}</span><i>${icon('plus', 18)}</i></button><div class="fold${i ? '' : ' is-open'}"${i ? ' inert' : ''}><div><p>${d.text(answer)}</p></div></div></div>`,
  )}</div>`

export const buttons = (block: BlockOf<'buttons'>) =>
  `<p class="buttons">${each(block.items, ({ text, link, main, icon: sign }) => {
    const away = link.startsWith('#') ? '' : ' target="_blank" rel="noreferrer nofollow"'

    return `<a class="button${main ? ' is-main' : ''}" href="${esc(link)}"${away}>${sign ? icon(sign, 18) : ''}${cap(text)}</a>`
  })}</p>`

/** Заголовок группы разделов: стоит на белом, между плитками. */
export const group = (block: BlockOf<'group'>, d: Draw, id: string) =>
  `<header class="group" id="${id}"><h2>${d.text(block.title)}</h2>${block.text ? `<p>${d.text(block.text)}</p>` : ''}</header>`

/** Блоки рядом, по два в строке. */
export const pair = (block: BlockOf<'pair'>, d: Draw, blocks: DrawBlocks) =>
  `<div class="pair">${each(block.blocks, (one) => `<div>${blocks([one], d)}</div>`)}</div>`
