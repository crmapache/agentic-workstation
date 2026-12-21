import styles from '../ListBoxOption.module.scss'
import type { MatchedTextProps } from '../ListBoxOption.types'
import { splitByRanges } from '../ListBoxOption.utils'

/** Текст с подсвеченными местами, где совпал запрос: подпись варианта и кусок найденного. */
export const MatchedText = ({ text, highlight }: MatchedTextProps) =>
  splitByRanges(text, highlight).map((segment, index) =>
    segment.isMatch ? (
      <mark key={index} className={styles.match}>
        {segment.text}
      </mark>
    ) : (
      segment.text
    ),
  )
