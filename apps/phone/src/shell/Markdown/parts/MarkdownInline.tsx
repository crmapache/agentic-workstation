import type { Token, Tokens } from 'marked'

import type { MathToken } from '@agentic-workstation/feed-rules/markdown-lexer'

import styles from '../Markdown.module.scss'
import { safeHref, inlineTokens } from '../Markdown.utils'
import { CardText } from '../../CardText/CardText'
import { ForeignNumbersContext } from '../../CardText/CardText.context'
import { Formula } from '../../Formula/Formula'
import { PathText } from '../../PathText/PathText'

const Inline = ({ token }: { token: Token }) => {
  switch (token.type) {
    case 'strong':
      return (
        <strong className={styles.strong}>
          <MarkdownInline tokens={inlineTokens(token)} />
        </strong>
      )
    case 'em':
      return (
        <em>
          <MarkdownInline tokens={inlineTokens(token)} />
        </em>
      )
    case 'del':
      return (
        <del>
          <MarkdownInline tokens={inlineTokens(token)} />
        </del>
      )
    case 'codespan':
      return (
        <code className={styles.inlineCode}>
          <PathText text={(token as Tokens.Codespan).text} />
        </code>
      )
    case 'br':
      return <br />
    case 'math':
      return <Formula latex={(token as MathToken).text} display={false} />
    case 'link': {
      const link = token as Tokens.Link
      const href = safeHref(link.href)

      // Номер карточки в подписи ссылки своей ссылкой не становится: нажатие у них одно.
      return href ? (
        <a className={styles.link} href={href} target="_blank" rel="noopener noreferrer">
          <ForeignNumbersContext value={null}>
            <MarkdownInline tokens={link.tokens} />
          </ForeignNumbersContext>
        </a>
      ) : (
        <MarkdownInline tokens={link.tokens} />
      )
    }
    case 'image': {
      // Картинку по сети телефон не грузит: чужой адрес узнал бы, что разговор открыт.
      const image = token as Tokens.Image
      const href = safeHref(image.href)

      return href ? (
        <a className={styles.link} href={href} target="_blank" rel="noopener noreferrer">
          {image.text || href}
        </a>
      ) : (
        image.text
      )
    }
    case 'text': {
      const text = token as Tokens.Text

      return text.tokens ? (
        <MarkdownInline tokens={text.tokens} />
      ) : (
        <CardText text={text.text}>{(words) => <PathText text={words} />}</CardText>
      )
    }
    case 'escape':
      return (token as Tokens.Escape).text
    default:
      return 'raw' in token ? token.raw : null
  }
}

/** Строка текста: жирный, курсив, код, ссылки, формулы. HTML - текстом. */
export const MarkdownInline = ({ tokens }: { tokens: Token[] }) => (
  <>
    {tokens.map((token, index) => (
      <Inline key={index} token={token} />
    ))}
  </>
)
