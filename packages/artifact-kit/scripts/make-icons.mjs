import fs from 'node:fs'

/**
 * Собрать значки lucide в данные кита: страница рисует их строкой разметки, без React. Список
 * имён видит агент (справка скилла), поэтому берём ходовые, а не весь набор.
 *
 *   pnpm --filter @agentic-workstation/artifact-kit icons
 */
const NAMES = `
activity archive arrow-down-right arrow-right arrow-up arrow-up-down arrow-up-right audio-lines
badge-check banknote bell book-open bot box boxes brain briefcase bug building-complex calendar camera
car chart-column chart-line chart-pie check check-check chevron-down chevron-left chevron-right
chevrons-left-right circle-check circle-question-mark clock cloud code coffee coins compass copy cpu
credit-card crosshair crown database dollar-sign download droplet external-link eye file-text
funnel flag flame folder folder-open gauge gift git-branch git-merge globe graduation-cap
hand hard-drive heart hourglass house image inbox info key-round laptop layers layout-grid leaf
library lightbulb link list list-checks lock mail map map-pin maximize-2 megaphone message-circle
mic minus monitor moon mountain music network octagon-alert package palette pause pencil phone
plane play plug plus puzzle receipt reply rocket rotate-ccw route scale search send send-horizontal
server settings shapes shield-check shopping-cart smartphone face-slightly-smiling sparkles square-dashed-mouse-pointer
star sticky-note sun table-2 tag target terminal text-quote thermometer thumbs-down thumbs-up timer
train-front trash triangle-alert trophy truck umbrella upload user users utensils video volume-2 wallet
wand-sparkles wifi wrench x zap
`
  .trim()
  .split(/\s+/)
  .sort()

const draw = async (name) => {
  const { __iconData } = await import(
    new URL(`../node_modules/lucide-react/dist/esm/icons/${name}.mjs`, import.meta.url)
  )
  const nodes = __iconData.node

  return nodes
    .map(([tag, attrs]) => {
      const own = Object.entries(attrs).filter(([key]) => key !== 'key')

      return `<${tag}${own.map(([key, value]) => ` ${key}="${value}"`).join('')}/>`
    })
    .join('')
}

const lines = await Promise.all(NAMES.map(async (name) => `  '${name}': '${await draw(name)}',`))

fs.writeFileSync(
  new URL('../src/draw/icon-names.ts', import.meta.url),
  `/** Имена значков кита (lucide). Собрано scripts/make-icons.mjs, руками не править. */\nexport const ICON_NAMES = ${JSON.stringify(NAMES)} as const\n\nexport type IconName = (typeof ICON_NAMES)[number]\n`,
)
fs.writeFileSync(
  new URL('../src/draw/icon-data.ts', import.meta.url),
  `import type { IconName } from './icon-names.ts'\n\n/** Рисунки значков lucide (ISC). Собрано scripts/make-icons.mjs, руками не править. */\nexport const ICON_DATA: Record<IconName, string> = {\n${lines.join('\n')}\n}\n`,
)
console.log(NAMES.length)
