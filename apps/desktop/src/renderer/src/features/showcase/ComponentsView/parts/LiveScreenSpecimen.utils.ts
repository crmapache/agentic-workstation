/** Нарисованная страница для образца живой картинки: настоящих кадров у витрины нет. */
export const samplePage = async (): Promise<Uint8Array> => {
  const canvas = new OffscreenCanvas(960, 540)
  const context = canvas.getContext('2d')

  if (context) {
    context.fillStyle = 'white'
    context.fillRect(0, 0, 960, 540)
    context.fillStyle = 'lightgray'
    context.fillRect(0, 0, 960, 60)

    for (let row = 0; row < 7; row += 1)
      context.fillRect(60, 110 + row * 56, 520 + (row % 3) * 90, 24)
  }

  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.7 })

  return new Uint8Array(await blob.arrayBuffer())
}
