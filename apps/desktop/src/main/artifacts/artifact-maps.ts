import { mapKey } from '@agentic-workstation/artifact-kit/draw/context'
import type { Country } from '@agentic-workstation/artifact-kit/map/atlas'
import type { ArtifactDoc } from '@agentic-workstation/artifact-kit/schema/document'
import { mapsOf } from '@agentic-workstation/artifact-kit/schema/files'

/** Атлас мира читается с диска первой картой и дальше живёт в памяти: страниц с картами мало. */
let countries: Promise<Country[]> | null = null

const atlas = () =>
  (countries ??= Promise.all([
    import('@agentic-workstation/artifact-kit/map/atlas'),
    import('world-atlas/countries-10m.json'),
  ]).then(([{ countriesOf }, world]) => countriesOf(world.default)))

/** Контуры местности под карты страницы: считаются при сохранении, чужие серверы не нужны. */
export const withMaps = async (doc: ArtifactDoc): Promise<ArtifactDoc> => {
  const blocks = mapsOf(doc.blocks)
  if (!blocks.length) return doc
  const [{ frameOf }, world] = await Promise.all([
    import('@agentic-workstation/artifact-kit/map/frame'),
    atlas(),
  ])

  return {
    ...doc,
    maps: Object.fromEntries(blocks.map(({ points }) => [mapKey(points), frameOf(points, world)])),
  }
}
