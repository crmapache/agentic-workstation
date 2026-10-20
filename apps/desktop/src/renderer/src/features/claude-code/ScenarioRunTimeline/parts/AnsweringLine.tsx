import type { CSSProperties } from 'react'

import styles from '../ScenarioRunTimeline.module.scss'
import type { AnsweringLineProps } from '../ScenarioRunTimeline.types'

/**
 * «Главный поток пишет ответ» под словами человека, переливом по буквам, как строка «думает» в
 * ленте: ответ ляжет сюда же, и до него видно, что слова услышаны.
 */
export const AnsweringLine = ({ text }: AnsweringLineProps) => (
  <span role="status" className={styles.answering}>
    {[...text].map((letter, index) => (
      // eslint-disable-next-line no-restricted-syntax -- номер буквы задаёт задержку волны перелива
      <span key={index} style={{ '--letter': index } as CSSProperties}>
        {letter}
      </span>
    ))}
  </span>
)
