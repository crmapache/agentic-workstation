import { memo, useRef, useLayoutEffect, useSyncExternalStore } from 'react'
import clsx from 'clsx'

import {
  formulaNode,
  loadFormulas,
  formulasVersion,
  subscribeFormulas,
} from '@agentic-workstation/feed-rules/formulas'

import styles from './Formula.module.scss'

/**
 * Формула KaTeX в ответе - как в окне IDE (ADR 0207): блок и строка одним компонентом. Узел
 * строит библиотека из общего пакета, он клонируется на место, React его не рисует: из ответа на
 * экран не попадает ни строчки HTML. Пока KaTeX едет (ленивым куском, на первой формуле) или
 * формула не разобралась - на экране её исходник. latex - без разделителей, display - блоком.
 */
export const Formula = memo(({ latex, display }: { latex: string; display: boolean }) => {
  // Приезд библиотеки слышат только формулы, а не вся лента.
  useSyncExternalStore(subscribeFormulas, formulasVersion)

  const host = useRef<HTMLSpanElement>(null)
  const node = formulaNode(latex, display)
  const source = display ? `$$${latex}$$` : `$${latex}$`
  const Tag = display ? 'div' : 'span'

  useLayoutEffect(() => {
    if (!node) {
      loadFormulas()
      return
    }

    host.current?.replaceChildren(node.cloneNode(true))
  }, [node])

  return (
    <Tag className={clsx(styles.formula, display && styles.block)}>
      {node ? (
        <>
          <span ref={host} className={styles.glyphs} />
          <span className={styles.copySource} aria-hidden>
            {source}
          </span>
        </>
      ) : (
        <span className={styles.source}>{source}</span>
      )}
    </Tag>
  )
})

Formula.displayName = 'Formula'
