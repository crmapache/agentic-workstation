/** Широта в проекции Меркатора: контур карты и точки на нём считаются одним и тем же. */
export const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))
