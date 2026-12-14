/** Кусок находки: закрашенный (найденное) или нет. */
export type SnippetPiece = { text: string; hit: boolean }

/**
 * Кусок находки поиска по разговорам на части: найденные слова (spans - пары [начало, конец),
 * их измерил главный процесс IDE) и текст между ними. Пары идут по порядку; кривая (пустая, за
 * краем, налезающая на прошлую) пропускается - текст остаётся целым, просто без закраски.
 */
export const snippetPieces = (
  snippet: string,
  spans: readonly (readonly [number, number])[],
): SnippetPiece[] => {
  const pieces: SnippetPiece[] = []
  let at = 0

  for (const [start, end] of spans) {
    if (start < at || end <= start || end > snippet.length) continue
    if (start > at) pieces.push({ text: snippet.slice(at, start), hit: false })

    pieces.push({ text: snippet.slice(start, end), hit: true })
    at = end
  }

  if (at < snippet.length) pieces.push({ text: snippet.slice(at), hit: false })

  return pieces
}
