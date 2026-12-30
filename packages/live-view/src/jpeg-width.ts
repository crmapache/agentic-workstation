/**
 * Ширина JPEG из его заголовка, без распаковки: первый маркер кадра SOF0-SOF2. Не JPEG или обрезан - 0.
 */
export const jpegWidth = (jpeg: Uint8Array): number => {
  const view = new DataView(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength)

  for (let at = 2; at + 9 <= jpeg.length; at += 2 + view.getUint16(at + 2)) {
    const marker = view.getUint8(at + 1)

    if (view.getUint8(at) !== 0xff) return 0
    if (marker >= 0xc0 && marker <= 0xc2) return view.getUint16(at + 7)
  }

  return 0
}
