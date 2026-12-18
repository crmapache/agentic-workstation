/**
 * Байты файла - base64 для записи в каталог IDE: у вставленного из буфера (скриншот) пути нет, и
 * главный процесс получает его байтами. Общее у поля чата и комментария карточки трекера.
 */
export const base64Of = async (blob: Blob): Promise<string> => {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''

  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  }

  return btoa(binary)
}
