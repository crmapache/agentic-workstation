import '../styles/index.css'

import { mapKey } from '../draw/context.ts'
import { countriesOf } from '../map/atlas.ts'
import { frameOf } from '../map/frame.ts'
import { pickLang } from '../runtime/language.ts'
import { mountPage } from '../runtime/mount.ts'
import type { ArtifactDoc } from '../schema/document.ts'
import { mapsOf } from '../schema/files.ts'
import { PALETTES } from '../schema/plain.ts'
import type { Palette } from '../schema/plain.ts'
import { langOf } from '../words/interface.ts'
import { articleDoc } from './article-doc.ts'
import { localComments } from './local-host.ts'
import { longDocs } from './long-doc.ts'
import { referenceDoc } from './reference-doc.ts'
import { linkDoc, tripDoc } from './sample-docs.ts'
import { SEEDS } from './seeds.ts'
import { stressDoc } from './stress-doc.ts'
import { weekDoc } from './week-doc.ts'

/**
 * Витрина кита в браузере: `/demo.html?doc=guide&style=sage&as=owner&lang=es&still`. Только для разработки,
 * в сборку страницы не входит.
 */
const params = new URLSearchParams(location.search)
if (params.has('still')) document.documentElement.classList.add('is-still')
const DOCS: Record<string, unknown> = {
  kit: referenceDoc,
  guide: articleDoc,
  week: weekDoc,
  trip: tripDoc,
  link: linkDoc,
  stress: stressDoc,
  ...longDocs,
}
const name = params.get('doc') ?? 'kit'
// doc=custom - страница, которую подставила проверка ширин (scripts/check-widths.mjs).
const given: unknown = name === 'custom' ? await (await fetch('custom-doc.json')).json() : null
const doc = structuredClone(given ?? DOCS[name] ?? referenceDoc) as ArtifactDoc

const maps = mapsOf(doc.blocks).map((block) => block.points)
if (maps.length) {
  const { default: world } = await import('world-atlas/countries-10m.json')
  const countries = countriesOf(world)
  doc.maps = Object.fromEntries(maps.map((points) => [mapKey(points), frameOf(points, countries)]))
}

const style = params.get('style')
const isOwner = params.get('as') === 'owner'
const files = import.meta.glob<string>('./files/*', {
  query: '?url',
  import: 'default',
  eager: true,
})
const sizes = { width: 960, height: 540 }
doc.assets = Object.fromEntries(
  Object.keys(files).map((path) => {
    const file = path.slice('./files/'.length)
    const type = file.endsWith('.mp4')
      ? 'video/mp4'
      : file.endsWith('.m4a')
        ? 'audio/mp4'
        : 'image/svg+xml'

    return [`demo:${file}`, { name: file, type, size: 146_205, ...sizes }]
  }),
)

const key = params.get('key') ?? name
mountPage({
  key,
  doc,
  info: {
    palette: PALETTES.find((one) => one === style) ?? ('lavender' satisfies Palette),
    project: 'agentic-workstation',
    day: '2026-12-23',
  },
  urlOf: (src) => files[`./files/${src.slice('demo:'.length)}`] ?? src,
  lang: langOf(params.get('lang')) ?? pickLang(),
  comments: params.get('comments') === 'off' ? null : localComments(key, isOwner, SEEDS[name]),
  isCommentsOpen: params.has('open') || undefined,
  address: params.has('private') ? null : location.origin + location.pathname + location.search,
  isGuest: !isOwner,
  report: () => Promise.resolve(),
})
