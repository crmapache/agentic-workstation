import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import styles from '../CardModal.module.scss'
import type { CardDescriptionProps } from '../CardModal.types'
import { descriptionBlocks } from '../CardModal.utils'
import { DescriptionLine } from './DescriptionLine'

/**
 * Описание карточки на чтение: абзацы, заголовки, цитаты и списки ровным текстом для чтения,
 * ссылки живые. Пустое - тихой строкой, чтобы было видно, что описания нет, а не что оно не загрузилось.
 */
export const CardDescription = ({ text }: CardDescriptionProps) => {
  const { t } = useTranslation()
  const blocks = useMemo(() => descriptionBlocks(text), [text])

  if (blocks.length === 0) {
    return <p className={styles.empty}>{t('tracker.cardModal.noDescription')}</p>
  }

  return (
    <div className={styles.prose}>
      {blocks.map((block, index) => {
        if (block.kind === 'heading') {
          return (
            <h4 key={index} className={styles.proseHeading}>
              <DescriptionLine text={block.text} />
            </h4>
          )
        }

        if (block.kind === 'quote') {
          return (
            <blockquote key={index} className={styles.quote}>
              <DescriptionLine text={block.text} />
            </blockquote>
          )
        }

        if (block.kind === 'paragraph') {
          return (
            <p key={index} className={styles.paragraph}>
              <DescriptionLine text={block.text} />
            </p>
          )
        }

        const List = block.ordered ? 'ol' : 'ul'

        return (
          <List key={index} className={styles.list} start={block.ordered ? block.start : undefined}>
            {block.items.map((item, at) => (
              <li key={at} className={styles.listItem}>
                <DescriptionLine text={item} />
              </li>
            ))}
          </List>
        )
      })}
    </div>
  )
}
