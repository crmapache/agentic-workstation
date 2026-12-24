import type { Leaf } from '../schema/code-blocks.ts'
import type { BlockOf } from '../schema/registry.ts'
import type { Draw } from './context.ts'
import { cap, esc, each, icon, badge } from './html.ts'

/** Код, изменения, команды, папки, запросы и таблицы базы. */
const copyButton = (d: Draw, text: string) =>
  `<button type="button" class="tool" data-copy="${esc(text)}" aria-label="${esc(d.w.copy)}">${icon('copy', 16)}</button>`

/**
 * Разметка в примере кода без словарей языков: строки, комментарии и имена тегов своими тонами.
 * Один проход по регулярке, чтобы кавычка внутри комментария не открывала строку.
 */
const TOKENS =
  /(\/\*[\s\S]*?\*\/|(?:^|\s)(?:\/\/|#)[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|(<\/?[\w-]+)/g

const paint = (text: string) => {
  let last = 0
  let html = ''
  for (const match of text.matchAll(TOKENS)) {
    const [whole, comment, string, tag] = match
    html += esc(text.slice(last, match.index))
    if (comment) html += `<i>${esc(whole)}</i>`
    else if (string) html += `<em>${esc(whole)}</em>`
    else if (tag)
      html += `${esc(tag.replace(/[\w-]+$/, ''))}<b>${esc(/[\w-]+$/.exec(tag)?.[0] ?? '')}</b>`
    last = match.index + whole.length
  }

  return html + esc(text.slice(last))
}

export const code = (block: BlockOf<'code'>, d: Draw) => {
  const text = block.code.replace(/\s+$/, '')

  return `<div class="code"><div class="code-head"><span>${icon('file-text', 16)}${cap(block.name ?? block.lang ?? 'code')}</span>${copyButton(d, text)}</div><pre><code>${paint(text)}</code></pre></div>`
}

export const diff = (block: BlockOf<'diff'>) => {
  const rows = block.text.replace(/\s+$/, '').split('\n')
  const count = (sign: string) => rows.filter((row) => row.startsWith(sign)).length
  const kind = (row: string) =>
    row.startsWith('+') ? 'is-add' : row.startsWith('-') ? 'is-del' : ''

  return `<div class="code diff"><div class="code-head"><span>${icon('file-text', 16)}${cap(block.name)}</span><span class="diff-count" data-align-ignore="имя файла строчными, счёт цифрами"><b data-tone="good">${cap(`+${count('+')}`)}</b><b data-tone="bad">${cap(`-${count('-')}`)}</b></span></div><pre><code>${each(rows, (row) => `<span class="${kind(row)}">${esc(row) || ' '}</span>`)}</code></pre></div>`
}

const LINES = { command: 'is-cmd', output: 'is-out', ok: 'is-ok', error: 'is-bad' } as const

export const terminal = (block: BlockOf<'terminal'>, d: Draw) => {
  const commands = block.lines.filter((line) => line.kind === 'command').map((line) => line.text)

  return `<div class="code terminal"><div class="code-head"><span>${icon('terminal', 16)}${cap(block.name ?? 'Terminal')}</span>${commands.length ? copyButton(d, commands.join('\n')) : ''}</div><pre><code>${each(block.lines, (line) => `<span class="${LINES[line.kind]}">${esc(line.text) || ' '}</span>`)}</code></pre></div>`
}

const leaf = ({ name, note, files }: Leaf): string =>
  `<li>${icon(files ? 'folder-open' : 'file-text', 16)}${cap(name)}${note ? `<small>${cap(note)}</small>` : ''}${files ? `<ul>${each(files, leaf)}</ul>` : ''}</li>`

export const folders = (block: BlockOf<'folders'>) =>
  `<ul class="file-tree">${each(block.files, leaf)}</ul>`

const METHODS: Record<string, string> = { GET: 'info', POST: 'good', DELETE: 'bad' }

/** Запрос к серверу: метод, адрес, что передать и что вернётся. */
export const endpoint = (block: BlockOf<'endpoint'>, d: Draw) => {
  const params = each(
    block.params ?? [],
    ({ name, type, text, required }) =>
      `<li><span><code>${cap(name)}</code>${required ? badge(d.w.required, 'warn') : ''}</span><em>${cap(type)}</em><p>${text ? d.text(text) : ''}</p></li>`,
  )

  return `<div class="endpoint"><header><b data-tone="${METHODS[block.method] ?? 'warn'}">${cap(block.method)}</b><code>${esc(block.path).replaceAll('/', '/<wbr>')}</code>${copyButton(d, block.path)}</header>${block.text ? `<p>${d.text(block.text)}</p>` : ''}${params ? `<ul data-align-ignore="поле, тип и пояснение стоят на одной базовой линии">${params}</ul>` : ''}${block.reply ? `<pre><code>${esc(block.reply)}</code></pre>` : ''}</div>`
}

/** Таблицы данных: поля, типы, ключи и на что они ссылаются. */
export const schema = (block: BlockOf<'schema'>, d: Draw) =>
  `<div class="schema" data-align-ignore="поле и его тип стоят на одной базовой линии">${each(
    block.tables,
    ({ name, text, fields }) => {
      const rows = each(
        fields,
        (field) =>
          `<li><span class="${field.key || field.ref ? 'is-key' : ''}">${cap(field.name)}${field.key ? icon('key-round', 14) : ''}</span><em>${cap(field.type)}</em>${field.ref ? `<small>${icon('link', 13)}${cap(field.ref)}</small>` : ''}</li>`,
      )

      return `<div><header>${icon('table-2', 18)}<b>${cap(name)}</b>${text ? `<span>${d.text(text)}</span>` : ''}</header><ul>${rows}</ul></div>`
    },
  )}</div>`
