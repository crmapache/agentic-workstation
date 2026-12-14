import type { Token } from 'marked'

/** Ссылка, которую можно открыть: http, https и почта. Остальное (javascript:, file:) - текстом. */
export const safeHref = (href: string): string | null => {
  try {
    const url = new URL(href)

    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

/** Вложенные токены строки, если они есть; иначе сам текст токеном. */
export const inlineTokens = (token: Token): Token[] =>
  'tokens' in token && Array.isArray(token.tokens) ? token.tokens : []
