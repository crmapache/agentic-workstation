import type { RefObject } from 'react'
import { useState, useEffect } from 'react'

import { DEFAULT_RATIO } from './LiveScreen.constants'
import type { LiveScreenFeed, LiveScreenPointer } from './LiveScreen.types'

/**
 * Кадры - прямо на холст, мимо React: до полутора десятков в секунду. Рисуется всегда самый свежий:
 * пока один разбирается, остальные не копятся очередью, а заменяют друг друга. Спрятанная страница
 * не рисует ничего и догоняет одним кадром, когда её снова видно. Ответ - стрелка ИИ для слоя сверху и
 * форма кадра: по ней поле картинки стоит ровно под ней.
 */
export const useLiveCanvas = (
  canvasRef: RefObject<HTMLCanvasElement | null>,
  feed: LiveScreenFeed,
): { pointer: LiveScreenPointer | null; ratio: number } => {
  const [pointer, setPointer] = useState<LiveScreenPointer | null>(null)
  const [ratio, setRatio] = useState(DEFAULT_RATIO)

  useEffect(() => {
    const context = canvasRef.current?.getContext('bitmaprenderer')
    let waiting: Uint8Array | null = null
    let isBusy = false
    let isGone = false

    const draw = async () => {
      if (isBusy || !waiting || document.hidden) return

      const jpeg = waiting

      waiting = null
      isBusy = true

      try {
        // Копия: Blob не берёт память, которую кадр делит с соседями.
        const bitmap = await createImageBitmap(new Blob([jpeg.slice()], { type: 'image/jpeg' }))

        if (isGone) bitmap.close()
        else {
          setRatio(bitmap.width / bitmap.height)
          context?.transferFromImageBitmap(bitmap)
        }
      } catch {
        // Битый кадр: на экране остаётся прошлый, следующий придёт.
      }

      isBusy = false
      if (!isGone) void draw()
    }
    const handleVisible = () => void draw()
    const off = feed.subscribe((picture) => {
      setPointer(picture.pointer)

      if (!picture.jpeg) return

      waiting = picture.jpeg
      void draw()
    })

    document.addEventListener('visibilitychange', handleVisible)

    return () => {
      isGone = true
      off()
      document.removeEventListener('visibilitychange', handleVisible)
    }
  }, [canvasRef, feed])

  return { pointer, ratio }
}
