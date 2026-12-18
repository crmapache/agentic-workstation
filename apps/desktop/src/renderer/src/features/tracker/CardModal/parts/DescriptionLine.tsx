import { useMemo } from 'react'

import styles from '../CardModal.module.scss'
import type { DescriptionLineProps } from '../CardModal.types'
import { descriptionPieces } from '../CardModal.utils'

/**
 * Строка описания на чтение: адрес сайта и ссылка с подписью - живая ссылка (окно отдаёт её
 * браузеру человека, а не уводит IDE по ней), `код` - моноширинной плашкой, **жирное** - жирным.
 */
export const DescriptionLine = ({ text }: DescriptionLineProps) => {
  const pieces = useMemo(() => descriptionPieces(text), [text])

  return pieces.map((piece, index) => {
    switch (piece.kind) {
      case 'link':
        return (
          <a
            key={index}
            className={styles.link}
            href={piece.href ?? piece.text}
            target="_blank"
            rel="noreferrer">
            {piece.text}
          </a>
        )
      case 'code':
        return (
          <code key={index} className={styles.code}>
            {piece.text}
          </code>
        )
      case 'strong':
        return (
          <strong key={index} className={styles.strong}>
            {piece.text}
          </strong>
        )
      case 'text':
        return piece.text
    }
  })
}
