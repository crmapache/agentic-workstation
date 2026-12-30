import type { ClipboardEvent } from 'react'
import { useMemo, Fragment } from 'react'

import { BREAK_ATTRIBUTE, TOKEN_ATTRIBUTE } from '../UserMessage.constants'
import styles from '../UserMessage.module.scss'
import type { MessageBodyProps } from '../UserMessage.types'
import {
  pickedTokens,
  messagePictures,
  splitParagraphs,
  startsLineBelow,
} from '../UserMessage.utils'
import { clipboardHtml, clipboardTextOf } from '../../draft-clipboard.utils'
import { useFeedScope } from '../../feed-scope.context'
import { copiedPictures, pastedOrdinals } from '../../message.utils'
import { ForeignNumbersContext } from '../../CardNumbers/CardNumbers.context'
import { useForeignNumbers } from '../../CardNumbers/CardNumbers.hooks'
import { LinkedText } from '../../LinkedText/LinkedText'
import { usePanelProvider } from '../../../../state/panel-provider.context'
import { PastedText } from './PastedText'
import { SentChip } from './SentChip'

/**
 * Слова и вложения сообщения ровно как написаны: без разметки и своих переносов, адреса,
 * пути и номера карточек - живыми ссылками, вложения - чипами на своих местах в тексте. Картинка
 * открывается крупно тем же, что показывает под курсором. Выделенное с чипами копируется
 * как из поля ввода: команда и путь текстом, без разрывов строк вокруг плашки, а вставленное
 * обратно в поле (и в поле другого чата) снова становится чипами, картинка - с байтами из журнала.
 */
export const MessageBody = ({ tokens, messageId, onOpenPicture }: MessageBodyProps) => {
  const { conversationId } = useFeedScope()
  const provider = usePanelProvider()
  // Номер картинки среди вставленных и что за каждым чипом - раз на сообщение, а не на чип.
  const ordinals = useMemo(() => pastedOrdinals(tokens), [tokens])
  const pictures = useMemo(
    () => messagePictures(tokens, ordinals, conversationId, messageId),
    [tokens, ordinals, conversationId, messageId],
  )

  const foreign = useForeignNumbers(
    tokens.map((token) => (token.kind === 'text' ? token.value : '')).join('\n'),
  )

  if (tokens.length === 0) return null

  // Браузер окружал бы плашку переводами строк: её слои - флексы, а их он копирует абзацами.
  const handleCopy = (event: ClipboardEvent<HTMLDivElement>) => {
    const selection = window.getSelection()
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null
    const picked = range ? pickedTokens(event.currentTarget, range, tokens) : null

    if (!picked) return

    const pictures = copiedPictures(
      picked.tokens,
      picked.sources.map((source) => ordinals[source] ?? -1),
      { provider, conversationId, messageId },
    )

    event.preventDefault()
    event.clipboardData.setData('text/plain', clipboardTextOf(picked.tokens))
    event.clipboardData.setData('text/html', clipboardHtml(picked.tokens, pictures))
  }

  return (
    <ForeignNumbersContext value={foreign}>
      <div className={styles.body} onCopy={handleCopy}>
        {tokens.map((token, index) => {
          // Пустая строка между абзацами - коротким зазором, а не высотой целой строки.
          if (token.kind === 'text') {
            return (
              <Fragment key={index}>
                {splitParagraphs(token.value).map((paragraph, part) => (
                  <Fragment key={part}>
                    {part > 0 && (
                      <span
                        className={styles.paragraphGap}
                        {...{ [BREAK_ATTRIBUTE]: '' }}
                        aria-hidden
                      />
                    )}
                    <LinkedText text={paragraph} />
                  </Fragment>
                ))}
              </Fragment>
            )
          }

          const picture = pictures[index] ?? null
          const openPicture = picture ? () => onOpenPicture(picture, token.chip) : undefined

          // Обёртка без своей коробки: только метка куска для копии выделенного.
          return (
            <span
              key={index}
              className={styles.token}
              {...{ [TOKEN_ATTRIBUTE]: index }}
              data-line-start={startsLineBelow(tokens, index) ? '' : undefined}>
              {token.chip.kind === 'paste' ? (
                <PastedText chip={token.chip} isBlock={index === tokens.length - 1} />
              ) : (
                <SentChip
                  chip={token.chip}
                  messageId={messageId}
                  picture={picture}
                  onOpen={openPicture}
                />
              )}
            </span>
          )
        })}
      </div>
    </ForeignNumbersContext>
  )
}
