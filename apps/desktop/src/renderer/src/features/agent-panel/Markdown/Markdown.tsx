import { memo, useMemo } from 'react'
import clsx from 'clsx'

import { unfinishedAddress } from '@shared/ide-address'

import { lexMarkdown } from '@agentic-workstation/feed-rules/markdown-lexer'

import { ForeignNumbersContext } from '../CardNumbers/CardNumbers.context'
import { useForeignNumbers } from '../CardNumbers/CardNumbers.hooks'
import { MarkdownLinksContext, UnfinishedAddressContext } from './Markdown.context'
import styles from './Markdown.module.scss'
import type { MarkdownProps } from './Markdown.types'
import { MarkdownBlocks } from './parts/MarkdownBlocks'

/**
 * Текст в разметке Markdown: ответ модели, план, отчёт субагента. Разбор - marked со
 * своими заборами кода (правило ACC) и формулами, отрисовка - свои React-элементы, без
 * innerHTML: HTML из ответа показывается текстом, ссылки открываются в браузере, пути и
 * адреса `aw://…` - в IDE, номера карточек - на доске трекера.
 */
export const Markdown = memo(({ text, tinted = false, growing = false }: MarkdownProps) => {
  const tokens = useMemo(() => lexMarkdown(text), [text])
  const links = Object.keys(tokens.links).join('\n')
  const foreign = useForeignNumbers(text, growing)

  return (
    <MarkdownLinksContext value={links}>
      <ForeignNumbersContext value={foreign}>
        <UnfinishedAddressContext value={growing ? unfinishedAddress(text) : ''}>
          <div className={clsx(styles.markdown, tinted && styles.tinted)}>
            <MarkdownBlocks tokens={tokens} />
          </div>
        </UnfinishedAddressContext>
      </ForeignNumbersContext>
    </MarkdownLinksContext>
  )
})

Markdown.displayName = 'Markdown'
