import { feature } from 'topojson-client'
import type { Topology, GeometryCollection } from 'topojson-specification'

/** Страны мира из Natural Earth (общественное достояние, пакет world-atlas). */
export type Ring = readonly (readonly [lon: number, lat: number])[]

export interface Country {
  name: string
  rings: Ring[]
  box: [west: number, south: number, east: number, north: number]
}

export const countriesOf = (topology: unknown): Country[] => {
  const world = topology as Topology<{ countries: GeometryCollection }>

  return feature(world, world.objects.countries).features.flatMap(
    ({ geometry, properties, id }) => {
      if (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon') return []
      const name = String((properties as { name?: string } | null)?.name ?? id ?? '')
      const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
      // Каждый кусок страны - сам по себе: заморские части не растягивают её на полмира.
      return polygons.map((polygon) => {
        const rings = polygon as unknown as Ring[]
        const all = rings.flat()
        const xs = all.map(([lon]) => lon)
        const ys = all.map(([, lat]) => lat)
        const least = (list: number[]) => list.reduce((a, b) => Math.min(a, b), Infinity)
        const most = (list: number[]) => list.reduce((a, b) => Math.max(a, b), -Infinity)

        return { name, rings, box: [least(xs), least(ys), most(xs), most(ys)] }
      })
    },
  )
}
