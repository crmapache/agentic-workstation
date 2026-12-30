import '@agentic-workstation/artifact-kit/styles/onest.css'

import { memo, useRef, useLayoutEffect } from 'react'

import { isCanvas } from '@shared/artifacts'

import { fitLayouts } from '@agentic-workstation/artifact-kit/runtime/fit'

import { CanvasCover } from '../CanvasCover/CanvasCover'
import styles from './Cover.module.scss'
import type { CoverProps } from './Cover.types'
import { coverHtml, coverSheet } from './Cover.utils'

/** Обложка артефакта: у холста - снимок, у страницы - её шапка, нарисованная китом. */
export const Cover = memo(({ card }: CoverProps) =>
  isCanvas(card) ? <CanvasCover card={card} /> : <PageCover card={card} />,
)

Cover.displayName = 'Cover'

/**
 * Обложка страницы на полке и в чате: настоящая шапка и первые плитки, уменьшенные под место. Рисует
 * её кит в теневом дереве - стили страницы до окна не дотягиваются, а фрейма на каждую плитку нет.
 */
const PageCover = ({ card }: CoverProps) => {
  const host = useRef<HTMLSpanElement>(null)
  const { cover, palette, project, changedAt } = card

  useLayoutEffect(() => {
    const node = host.current
    if (!node) return
    const root = node.shadowRoot ?? node.attachShadow({ mode: 'open' })
    root.adoptedStyleSheets = [coverSheet()]
    root.innerHTML = coverHtml({ cover, palette, project, changedAt })
    fitLayouts(root)
  }, [cover, palette, project, changedAt])

  return <span ref={host} className={styles.cover} inert aria-hidden />
}
