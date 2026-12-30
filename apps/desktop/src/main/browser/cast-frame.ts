/** Качество JPEG живой картинки: текст страницы ещё читается, а кадр вдвое легче, чем на 75. */
export const CAST_QUALITY = 55

/** Кадр трансляции Chrome (`Page.screencastFrame`). */
export type CastFrame = {
  jpeg: Buffer
  /** Чем ответить Chrome, чтобы он прислал следующий. */
  ack: number
  /** Размер окна страницы в кадре, CSS-пиксели. */
  size: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** Разобрать событие; чужое и битое - null. */
export const parseCastFrame = (params: unknown): CastFrame | null => {
  if (!isRecord(params)) return null

  const { data, sessionId, metadata } = params

  if (typeof data !== 'string' || typeof sessionId !== 'number') return null

  const { deviceWidth, deviceHeight } = isRecord(metadata) ? metadata : {}

  return {
    jpeg: Buffer.from(data, 'base64'),
    ack: sessionId,
    size: `${String(deviceWidth)}x${String(deviceHeight)}`,
  }
}
