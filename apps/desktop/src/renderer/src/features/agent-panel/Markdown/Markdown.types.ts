import type { ReactNode } from 'react'
import type { Token, Tokens } from 'marked'

export type MarkdownProps = {
  text: string
  /**
   * Текст лежит в тонированной карточке (находки ревью): код и пути - плашкой её тона
   * (`--tone` карточки), а не тёмной подложкой ответа.
   */
  tinted?: boolean | undefined
  /** Текст ещё печатается: номер карточки или адрес на его конце может оказаться другим и ссылкой не встаёт. */
  growing?: boolean | undefined
}

export type MarkdownTokensProps = {
  tokens: readonly Token[]
}

export type MarkdownTokenProps = {
  token: Token
}

export type MarkdownInlineProps = {
  tokens: readonly Token[]
  /**
   * Куски внутри ссылки: путь и код там не нажимаются отдельно - кнопка внутри ссылки
   * спорила бы с ней за нажатие.
   */
  plain?: boolean | undefined
}

export type MarkdownInlineTokenProps = {
  token: Token
  plain: boolean
}

export type MarkdownListProps = {
  list: Tokens.List
}

export type MarkdownQuoteProps = {
  quote: Tokens.Blockquote
}

export type MarkdownTableProps = {
  table: Tokens.Table
}

export type InlineCodeProps = {
  text: string
}

/** Выравнивание колонки таблицы. */
export type ColumnAlign = 'left' | 'center' | 'right'

/** Ссылка Markdown не на сайт: адрес как написан и подпись ссылки. */
export type FileLinkProps = { href: string; children: ReactNode }
