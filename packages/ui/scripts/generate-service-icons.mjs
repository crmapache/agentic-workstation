/**
 * Собирает логотипы сервисов (ADR 0254) из одного списка - service-icons.json рядом, строка на
 * сервис: id, имя, группа, тон, хосты, слова и рисунок. Из него - две части: рисунки и тона для
 * дизайн-системы (ServiceIcon) и узнавание сервиса (имя, хосты, слова) для IDE: главный процесс
 * дизайн-систему не импортирует (ADR 0002), а список сервисов нужен и ему.
 *
 * Запуск из packages/ui: `pnpm services:generate`. Новый сервис - строка в service-icons.json и
 * запуск; рисунок не по правилам набора (service-icon-grammar.mjs) генератор не пропустит.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { grammarProblems } from './service-icon-grammar.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SOURCE = join(HERE, 'service-icons.json')
const ART_OUTPUT = join(HERE, '../src/components/ServiceIcon/service-icon-set.generated.ts')
const CATALOG_OUTPUT = join(HERE, '../../../apps/desktop/src/shared/service-catalog.generated.ts')

const TONES = new Set([
  'blue',
  'cyan',
  'teal',
  'green',
  'yellow',
  'orange',
  'red',
  'violet',
  'pink',
  'neutral',
])

const HEADER = `// Создано packages/ui/scripts/generate-service-icons.mjs из service-icons.json. Руками не
// править: поменять список и запустить \`pnpm services:generate\` в packages/ui.
`

const services = JSON.parse(readFileSync(SOURCE, 'utf8'))
const problems = []
const owners = new Map()

/** Хост и слово - у одного сервиса: иначе значок решал бы порядок строк. */
const claim = (kind, value, id) => {
  const key = `${kind} «${value}»`

  if (owners.has(key)) problems.push(`${id}: ${key} уже у ${owners.get(key)}`)

  owners.set(key, id)
}

for (const { id, name, group, tone, hosts, words, nodes } of services) {
  claim('id', id, id)
  hosts.forEach((host) => claim('хост', host, id))
  words.forEach((word) => claim('слово', word, id))

  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) problems.push(`${id}: id не kebab-case`)
  if (!name || !group) problems.push(`${id}: нет имени или группы`)
  if (!TONES.has(tone)) problems.push(`${id}: незнакомый тон ${tone}`)

  for (const text of [...hosts, ...words]) {
    if (text !== text.trim().toLowerCase() || !text) problems.push(`${id}: «${text}» не строчными`)
  }

  problems.push(...grammarProblems(nodes).map((problem) => `${id}: ${problem}`))
}

if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}

/** JSON строкой, как у иконок файлов: так его не разворачивает prettier и быстрее читает V8. */
const literal = (value) =>
  `'${JSON.stringify(value).replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`

const art = Object.fromEntries(services.map(({ id, tone, nodes }) => [id, { tone, nodes }]))
const catalog = services.map(({ id, name, group, hosts, words }) => ({
  id,
  name,
  group,
  hosts,
  words,
}))

writeFileSync(
  ART_OUTPUT,
  `${HEADER}import type { ServiceIconSet } from './ServiceIcon.types'

export const SERVICE_ICON_SET = JSON.parse(
  ${literal(art)},
) as ServiceIconSet
`,
)
writeFileSync(
  CATALOG_OUTPUT,
  `${HEADER}import type { ServiceEntry } from './secret-icons'

export const SERVICE_CATALOG = JSON.parse(
  ${literal(catalog)},
) as ServiceEntry[]
`,
)

console.log(`Логотипов: ${services.length}`)
