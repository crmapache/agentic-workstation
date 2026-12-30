import { memo, useMemo } from 'react'

import { lexMarkdown } from '@agentic-workstation/feed-rules/markdown-lexer'

import { ForeignNumbersContext } from '../CardText/CardText.context'
import { useForeignNumbers } from '../CardText/CardText.hooks'
import styles from './Markdown.module.scss'
import { MarkdownBlocks } from './parts/MarkdownBlocks'

/**
 * Текст в разметке Markdown: ответ модели, план, слова головы сценария. Разбор - общий с окном IDE
 * (ADR 0207: marked, заборы кода по правилу ACC, формулы), отрисовка - свои React-элементы, без
 * innerHTML: HTML из ответа показывается текстом, ссылки - только http, https и почта, картинки по
 * сети не грузятся (вместо них - ссылка), формулы рисует KaTeX. quotable - выделенное в нём можно
 * процитировать в поле (ответ модели в ленте разговора). growing - текст ещё печатается: номер карточки
 * на его конце может оказаться другим и ссылкой не встаёт.
 */
export const Markdown = memo(
  ({
    text,
    quotable = false,
    growing = false,
  }: {
    text: string
    quotable?: boolean
    growing?: boolean
  }) => {
    const tokens = useMemo(() => lexMarkdown(text), [text])
    const foreign = useForeignNumbers(text, growing)

    return (
      <ForeignNumbersContext value={foreign}>
        <div className={styles.markdown} data-quotable={quotable || undefined}>
          <MarkdownBlocks tokens={tokens} />
        </div>
      </ForeignNumbersContext>
    )
  },
)

Markdown.displayName = 'Markdown'
